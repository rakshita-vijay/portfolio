#!/usr/bin/env python3
"""
instant-resume-maker.py

Repurposed from bs.py: instead of fetching a URL over the network, this reads
the portfolio's own index.html straight off disk (same idea as
requests.get(url).text, just local), pulls out the resume-relevant sections
with BeautifulSoup, and drops them into a formal LaTeX template -- same as
bs.py's "map extracted text into a LaTeX resume template" step, just with all
the actual sections (education, experience, projects, etc.) instead of just
name + bio.

Run this any time index.html changes:
    python3 instant-resume-maker.py

Output: assets/resume.pdf -- already what the site's "Download resume"
button links to, so refreshing the page after a run picks up the update.

Requires: beautifulsoup4  (pip install beautifulsoup4 --break-system-packages)
          a LaTeX install with pdflatex on PATH
"""

import re
import subprocess
import sys
from pathlib import Path
from bs4 import BeautifulSoup

HERE = Path(__file__).parent
HTML_PATH = HERE / "index.html"
ASSETS_DIR = HERE / "assets"
TEX_NAME = "resume.tex"  # pdflatex names its output after this stem

# --- LaTeX escaping -----------------------------------------------------
SPECIAL = {
    "&": r"\&", "%": r"\%", "$": r"\$", "#": r"\#", "_": r"\_",
    "{": r"\{", "}": r"\}", "~": r"\textasciitilde{}", "^": r"\textasciicircum{}",
    "\u2014": "---", "\u2013": "--",           # em dash, en dash
    "\u2192": r"$\rightarrow$",                 # →
    "\u00b7": r"$\cdot$",                       # ·
    "\u2018": "`", "\u2019": "'", "\u201c": "``", "\u201d": "''",
}

def esc(text: str) -> str:
    text = " ".join(text.split())  # collapse whitespace, same as bs.py's strip=True
    return "".join(SPECIAL.get(ch, ch) for ch in text)

# --- extraction -----------------------------------------------------------
def entry_block(article):
    h3 = article.select_one("h3")
    period = article.select_one(".entry-period")
    sub = article.select_one(".entry-sub")
    bullets = [li.get_text() for li in article.select(".bullet-list li")]
    tags = [t.get_text() for t in article.select(".tag-row .tag")]
    return {
        "title": h3.get_text() if h3 else "",
        "period": period.get_text() if period else "",
        "sub": sub.get_text() if sub else "",
        "bullets": bullets,
        "tags": tags,
    }

def reveal_value(soup, kind, href_prefix):
    """Email/phone are click-to-reveal buttons: the real value lives in data-value.
    Falls back to a plain mailto:/tel: link if the markup ever changes back."""
    el = soup.select_one('[data-reveal="%s"]' % kind)
    if el and el.get("data-value"):
        return el["data-value"].strip()
    a = soup.select_one('a[href^="%s"]' % href_prefix)
    return a["href"][len(href_prefix):].strip() if a else ""

def format_phone(raw):
    """+919360341628 -> +91 93603 41628 (Indian numbers); anything else unchanged."""
    m = re.fullmatch(r"\+91(\d{5})(\d{5})", re.sub(r"[\s-]", "", raw))
    return "+91 %s %s" % m.groups() if m else raw

def handle(url):
    """https://github.com/rakshita-vijay -> rakshita-vijay"""
    parts = [p for p in url.split("?")[0].split("/") if p]
    return parts[-1] if parts else url

def skill_groups(soup):
    """Anything on the page tagged data-group="Label" becomes a "Label: a, b, c" line,
    in page order. data-resume="Full Name" overrides the chip text for the resume."""
    groups = {}
    for el in soup.select("[data-group]"):
        item = " ".join((el.get("data-resume") or el.get_text()).split())
        groups.setdefault(" ".join(el["data-group"].split()), []).append(item)
    return [(k, ", ".join(v)) for k, v in groups.items()]

def extract(soup):
    return {
        "name": soup.select_one(".name").get_text(),
        "email": reveal_value(soup, "email", "mailto:"),
        "phone": format_phone(reveal_value(soup, "tel", "tel:")),
        "socials": {a.get_text(strip=True): a["href"] for a in soup.select(".social-row a")},
        "about": [p.get_text() for p in soup.select("#about .prose p")],
        "education": [entry_block(e) for e in soup.select("#education .entry")],
        "skills": skill_groups(soup),
        "stack": [c.get_text() for c in soup.select("#stack .stack-chip")],
        "experience": [entry_block(e) for e in soup.select("#experience .entry")],
        "projects": [entry_block(e) for e in soup.select("#projects .entry")],
        "leadership": [entry_block(e) for e in soup.select("#leadership .entry")],
        "extras": [entry_block(e) for e in soup.select("#extras .entry")],
    }

# --- LaTeX template ---------------------------------------------------------
PREAMBLE = r"""\documentclass[10pt,letterpaper]{article}
\usepackage[margin=0.5in]{geometry}
\usepackage{mathptmx}
\usepackage{titlesec}
\usepackage{enumitem}
\usepackage{hyperref}
\usepackage{xcolor}
\usepackage[T1]{fontenc}
\usepackage{fontawesome5}
\newcommand{\seticon}[1]{{\csname #1\endcsname}}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0pt}
\definecolor{linkcol}{HTML}{1a4480}
\hypersetup{colorlinks=true, urlcolor=linkcol}
\titleformat{\section}{\large\bfseries}{}{0pt}{}[\vspace{-2pt}\titlerule]
\titlespacing{\section}{0pt}{0pt}{4pt}
\newcommand{\head}[2]{{\bfseries #1} \hfill {\itshape #2}\\}
\newcommand{\subline}[1]{{\itshape #1}\\[2pt]}
\setlist[itemize]{leftmargin=14pt, itemsep=1pt, topsep=2pt, parsep=0pt}
\begin{document}
"""

def entries_section(title, entries):
    if not entries:
        return []
    out = [r"\section*{%s}" % esc(title)]
    for e in entries:
        head = esc(e["title"])
        if e["tags"]:
            head += r" \normalfont{\small(%s)}" % esc(", ".join(e["tags"]))
        out.append(r"\head{%s}{%s}" % (head, esc(e["period"])))
        if e["sub"]:
            if e["bullets"]:
                out.append(r"\subline{%s}" % esc(e["sub"]))
            else:
                # no bullets follow: skip the trailing line break, or it leaves an empty line
                out.append(r"{\itshape %s}" % esc(e["sub"]))
        if e["bullets"]:
            out.append(r"\vspace{-8pt}")
            out.append(r"\begin{itemize}")
            out += [r"\item " + esc(b) for b in e["bullets"]]
            out.append(r"\end{itemize}")
        out.append(r"\par\vspace{6pt}")
    return out

def build_tex(d):
    L = [PREAMBLE]

    # header: name, then  phone | email | linkedin | github  with icons
    ICONS = {"linkedin": "faLinkedin", "github": "faGithub"}
    pieces = []
    if d["phone"]:
        pieces.append(r"\seticon{faPhone}\ %s" % esc(d["phone"]))
    if d["email"]:
        pieces.append(r"\href{mailto:%s}{\seticon{faEnvelope}\ \underline{%s}}" % (d["email"], esc(d["email"])))
    socials = sorted(d["socials"].items(), key=lambda kv: kv[0].lower() != "linkedin")  # LinkedIn first
    for label, url in socials:
        icon = ICONS.get(label.lower())
        shown = esc(handle(url))
        if icon:
            pieces.append(r"\href{%s}{\seticon{%s}\ \underline{%s}}" % (url, icon, shown))
        else:
            pieces.append(r"\href{%s}{\underline{%s}}" % (url, esc(label)))
    L.append(r"\begin{center}")
    L.append(r"\hypersetup{urlcolor=black}")  # header links black + underlined
    L.append(r"\textbf{\huge %s} \\ \vspace{1pt}" % esc(d["name"]))
    L.append(r"\small " + r" \quad ".join(pieces))
    L.append(r"\hypersetup{urlcolor=linkcol}")
    L.append(r"\end{center}")
    L.append(r"\vspace{4pt}")

    if d["about"]:
        L.append(r"\section*{About}")
        for i, p in enumerate(d["about"]):
            sep = r"\\[3pt]" if i < len(d["about"]) - 1 else r"\\"
            L.append(esc(p) + sep)
        L.append(r"\par\vspace{-5pt}")

    if d["education"]:
        L.append(r"\section*{Education}")
        for e in d["education"]:
            L.append(r"\head{%s}{%s}" % (esc(e["title"]), esc(e["period"])))
            if e["sub"]:
                L.append(esc(e["sub"]) + r"\\[2pt]")
            L.append(r"\par\vspace{-5pt}")

    if d["skills"] or d["stack"]:
        L.append(r"\section*{Technical Skills}")
        if d["skills"]:
            L.append(r"\begin{itemize}[label={}, itemsep=0pt, topsep=0pt]")
            L.append(r"\small")
            L += [r"\item \textbf{%s}: %s" % (esc(k), esc(v)) for k, v in d["skills"]]
            L.append(r"\end{itemize}")
            L.append(r"\par\vspace{5pt}")
        else:
            L.append(esc(", ".join(d["stack"])))
            L.append(r"\par\vspace{9pt}")

    L += entries_section("Experience", d["experience"])
    L += entries_section("Projects", d["projects"])
    L += entries_section("Leadership", d["leadership"])
    L += entries_section("Talks & Workshops", d["extras"])

    L.append(r"\end{document}")
    return "\n".join(L)

def main():
    if not HTML_PATH.exists():
        sys.exit(f"Can't find {HTML_PATH}")

    # Same shape as bs.py's requests.get(url).text -> BeautifulSoup(...),
    # just reading the local file instead of fetching it over HTTP.
    soup = BeautifulSoup(HTML_PATH.read_text(encoding="utf-8"), "html.parser")
    for el in soup.select("[data-resume-skip]"):  # shown on the site, left off the resume
        el.decompose()
    data = extract(soup)
    tex_source = build_tex(data)

    ASSETS_DIR.mkdir(exist_ok=True)
    tex_path = ASSETS_DIR / TEX_NAME
    tex_path.write_text(tex_source, encoding="utf-8")

    result = subprocess.run(
        ["pdflatex", "-interaction=nonstopmode", "-halt-on-error", TEX_NAME],
        cwd=ASSETS_DIR, capture_output=True, text=True,
    )
    if result.returncode != 0:
        print(result.stdout[-3000:])
        sys.exit("pdflatex failed -- see log above")

    # Clean up LaTeX build artifacts, keep only the .tex source + .pdf
    for ext in (".aux", ".log", ".out"):
        (ASSETS_DIR / f"resume{ext}").unlink(missing_ok=True)

    print(f"Wrote {ASSETS_DIR / 'resume.pdf'}")

if __name__ == "__main__":
    main()
