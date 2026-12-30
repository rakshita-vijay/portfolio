#!/usr/bin/env python3
"""
generate_resume.py

Parses index.html (the portfolio site) and generates a formal LaTeX resume,
then compiles it to resume.pdf. Run this any time index.html content changes
to keep resume.pdf in sync.

Usage:
    python3 generate_resume.py [path/to/index.html] [output_dir]

Requires: beautifulsoup4, a LaTeX distribution (pdflatex on PATH).
"""

import sys
import re
import subprocess
import tempfile
import shutil
from pathlib import Path
from bs4 import BeautifulSoup

LATEX_SPECIAL = {
    '&': r'\&', '%': r'\%', '$': r'\$', '#': r'\#',
    '_': r'\_', '{': r'\{', '}': r'\}', '~': r'\textasciitilde{}',
    '^': r'\textasciicircum{}', '\\': r'\textbackslash{}',
}
# order matters: backslash first so we don't double-escape our own output
_ESCAPE_RE = re.compile('|'.join(re.escape(k) for k in sorted(LATEX_SPECIAL, key=len, reverse=True)))

def esc(text: str) -> str:
    if text is None:
        return ""
    text = re.sub(r'\s+', ' ', text).strip()
    text = text.replace('\\', r'\textbackslash{}')
    for k, v in LATEX_SPECIAL.items():
        if k == '\\':
            continue
        text = text.replace(k, v)
    # normalize typographic dashes/ampersand-entities BeautifulSoup already decoded
    text = text.replace('—', '---').replace('–', '--')
    return text

def get_text(node):
    return node.get_text(" ", strip=True) if node else ""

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

def parse_portfolio(html_path: Path):
    soup = BeautifulSoup(html_path.read_text(encoding="utf-8"), "html.parser")
    for el in soup.select("[data-resume-skip]"):  # shown on the site, left off the resume
        el.decompose()
    data = {}

    data["name"] = get_text(soup.select_one(".id-block .name"))
    data["tagline"] = get_text(soup.select_one(".id-block .tagline"))

    meta = {}
    for row in soup.select(".meta-list .meta-row"):
        label = get_text(row.select_one(".meta-label"))
        value = get_text(row.select_one(".meta-value"))
        meta[label] = value
    data["meta"] = meta
    data["email"] = reveal_value(soup, "email", "mailto:")
    data["phone"] = format_phone(reveal_value(soup, "tel", "tel:"))

    socials = []
    for a in soup.select(".social-row a.social-btn"):
        socials.append({"label": get_text(a.select_one("span")), "href": a.get("href", "")})
    data["socials"] = socials

    data["about"] = [get_text(p) for p in soup.select("#about .prose p")]

    def parse_entries(section_id):
        entries = []
        section = soup.select_one(f"#{section_id}")
        if not section:
            return entries
        for entry in section.select(".entry"):
            e = {
                "title": get_text(entry.select_one(".entry-head h3")),
                "period": get_text(entry.select_one(".entry-period")),
                "sub": get_text(entry.select_one(".entry-sub")),
                "bullets": [get_text(li) for li in entry.select(".bullet-list li")],
                "tags": [get_text(t) for t in entry.select(".tag-row .tag")],
            }
            entries.append(e)
        return entries

    data["education"] = parse_entries("education")
    data["experience"] = parse_entries("experience")
    data["projects"] = parse_entries("projects")
    data["leadership"] = parse_entries("leadership")
    data["extras"] = parse_entries("extras")
    data["skills"] = skill_groups(soup)
    data["stack"] = [get_text(s) for s in soup.select("#stack .stack-chip")]

    return data


def build_tex(data: dict) -> str:
    name = esc(data["name"])
    email = data["email"]
    phone = data["phone"]

    # contact line: phone  email  linkedin  github, each with an icon,
    # links underlined (hidelinks keeps them black)
    ICONS = {"linkedin": "faLinkedin", "github": "faGithub"}
    contact_pieces = []
    if phone:
        contact_pieces.append(f"\\seticon{{faPhone}}\\ {esc(phone)}")
    if email:
        contact_pieces.append(f"\\href{{mailto:{email}}}{{\\seticon{{faEnvelope}}\\ \\underline{{{esc(email)}}}}}")
    socials = sorted(data["socials"], key=lambda s: s["label"].lower() != "linkedin")  # LinkedIn first
    for s in socials:
        if not s.get("href"):
            continue
        icon = ICONS.get(s["label"].lower())
        if icon:
            contact_pieces.append(f"\\href{{{s['href']}}}{{\\seticon{{{icon}}}\\ \\underline{{{esc(handle(s['href']))}}}}}")
        else:
            contact_pieces.append(f"\\href{{{s['href']}}}{{\\underline{{{esc(s['label'])}}}}}")
    contact_line = " \\quad ".join(contact_pieces)

    header = r"""
\begin{center}
    \textbf{\Huge \scshape """ + name + r"""} \\ \vspace{1pt}
    \small """ + contact_line + r"""
\end{center}
"""

    def section(title):
        return f"\n\\section{{{esc(title)}}}\n"

    def subheading_entry(e):
        """Education / Experience / Leadership / Extras — two-line heading + bullets."""
        out = "\\resumeSubheading\n"
        out += f"      {{{esc(e['title'])}}}{{{esc(e['period'])}}}\n"
        out += f"      {{{esc(e['sub'])}}}{{}}\n"
        if e["bullets"]:
            out += "      \\resumeItemListStart\n"
            for b in e["bullets"]:
                out += f"        \\resumeItem{{{esc(b)}}}\n"
            out += "      \\resumeItemListEnd\n"
        return out

    def project_entry(e):
        """Projects — single heading line (name | tech stack) + bullets."""
        heading_left = f"\\textbf{{{esc(e['title'])}}}"
        if e["tags"]:
            heading_left += f" $|$ \\emph{{{esc(', '.join(e['tags']))}}}"
        out = "\\resumeProjectHeading\n"
        out += f"      {{{heading_left}}}{{{esc(e['period'])}}}\n"
        if e["bullets"]:
            out += "      \\resumeItemListStart\n"
            for b in e["bullets"]:
                out += f"        \\resumeItem{{{esc(b)}}}\n"
            out += "      \\resumeItemListEnd\n"
        return out

    body = header

    if data["about"]:
        body += section("Summary")
        body += "\\small{" + esc(data["about"][0])
        if len(data["about"]) > 1:
            body += " " + esc(data["about"][1])
        body += "}\n\\vspace{-4pt}\n"

    if data["education"]:
        body += section("Education")
        body += "  \\resumeSubHeadingListStart\n"
        for e in data["education"]:
            body += subheading_entry(e)
        body += "  \\resumeSubHeadingListEnd\n"

    if data["experience"]:
        body += section("Experience")
        body += "  \\resumeSubHeadingListStart\n"
        for e in data["experience"]:
            body += subheading_entry(e)
        body += "  \\resumeSubHeadingListEnd\n"

    if data["projects"]:
        body += section("Projects")
        body += "  \\resumeSubHeadingListStart\n"
        for e in data["projects"]:
            body += project_entry(e)
        body += "  \\resumeSubHeadingListEnd\n"

    if data["leadership"]:
        body += section("Leadership")
        body += "  \\resumeSubHeadingListStart\n"
        for e in data["leadership"]:
            body += subheading_entry(e)
        body += "  \\resumeSubHeadingListEnd\n"

    if data["extras"]:
        body += section("Talks \\& Workshops")
        body += "  \\resumeSubHeadingListStart\n"
        for e in data["extras"]:
            body += subheading_entry(e)
        body += "  \\resumeSubHeadingListEnd\n"

    if data["skills"] or data["stack"]:
        body += section("Technical Skills")
        body += "  \\begin{itemize}[leftmargin=0.15in, label={}]\n"
        if data["skills"]:
            for k, v in data["skills"]:
                body += f"    \\small{{\\item{{\\textbf{{{esc(k)}}}: {esc(v)}}}}}\n"
        else:
            body += f"    \\small{{\\item{{\\textbf{{Skills}}{{: {esc(', '.join(data['stack']))}}}}}}}\n"
        body += "  \\end{itemize}\n"

    preamble = r"""
\documentclass[letterpaper,11pt]{article}

\usepackage{latexsym}
\usepackage[empty]{fullpage}
\usepackage{titlesec}
\usepackage{marvosym}
\usepackage[usenames,dvipsnames]{color}
\usepackage{verbatim}
\usepackage{enumitem}
\usepackage[hidelinks]{hyperref}
\usepackage{fancyhdr}
\usepackage[english]{babel}
\usepackage{tabularx}
\usepackage{fontawesome5}
\newcommand{\seticon}[1]{{\csname #1\endcsname}}
\input{glyphtounicode}

\pagestyle{fancy}
\fancyhf{}
\fancyfoot{}
\renewcommand{\headrulewidth}{0pt}
\renewcommand{\footrulewidth}{0pt}

\addtolength{\oddsidemargin}{-0.5in}
\addtolength{\evensidemargin}{-0.5in}
\addtolength{\textwidth}{1in}
\addtolength{\topmargin}{-.5in}
\addtolength{\textheight}{1.0in}

\urlstyle{same}

\raggedbottom
\raggedright
\setlength{\tabcolsep}{0in}

\titleformat{\section}{
  \vspace{-4pt}\scshape\raggedright\large
}{}{0em}{}[\color{black}\titlerule \vspace{-5pt}]

\pdfgentounicode=1

\newcommand{\resumeItem}[1]{
  \item\small{
    #1 \vspace{-2pt}
  }
}

\newcommand{\resumeSubheading}[4]{
  \vspace{-2pt}\item
    \begin{tabular*}{0.97\textwidth}[t]{l@{\extracolsep{\fill}}r}
      \textbf{#1} & #2 \\
      \textit{\small#3} & \textit{\small #4} \\
    \end{tabular*}\vspace{-7pt}
}

\newcommand{\resumeProjectHeading}[2]{
    \item
    \begin{tabular*}{0.97\textwidth}{l@{\extracolsep{\fill}}r}
      \small#1 & #2 \\
    \end{tabular*}\vspace{-7pt}
}

\newcommand{\resumeSubItem}[1]{\resumeItem{#1}\vspace{-4pt}}

\renewcommand\labelitemii{$\vcenter{\hbox{\tiny$\bullet$}}$}

\newcommand{\resumeSubHeadingListStart}{\begin{itemize}[leftmargin=0.15in, label={}]}
\newcommand{\resumeSubHeadingListEnd}{\end{itemize}}
\newcommand{\resumeItemListStart}{\begin{itemize}}
\newcommand{\resumeItemListEnd}{\end{itemize}\vspace{-5pt}}

\begin{document}
"""
    footer = r"""
\end{document}
"""
    return preamble + body + footer


def compile_pdf(tex_source: str, out_dir: Path, out_name: str = "resume"):
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        tex_path = tmp / f"{out_name}.tex"
        tex_path.write_text(tex_source, encoding="utf-8")
        for _ in range(2):  # run twice for hyperref/toc stability
            result = subprocess.run(
                ["pdflatex", "-interaction=nonstopmode", "-halt-on-error", f"{out_name}.tex"],
                cwd=tmp, capture_output=True, text=True
            )
        pdf_path = tmp / f"{out_name}.pdf"
        if not pdf_path.exists():
            print(result.stdout[-3000:])
            print(result.stderr[-2000:])
            raise RuntimeError("pdflatex failed to produce a PDF — see log above.")
        out_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy(pdf_path, out_dir / f"{out_name}.pdf")
        shutil.copy(tex_path, out_dir / f"{out_name}.tex")
        return out_dir / f"{out_name}.pdf"


def main():
    html_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("index.html")
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(".")

    data = parse_portfolio(html_path)
    tex = build_tex(data)
    pdf_path = compile_pdf(tex, out_dir)
    print(f"Generated {pdf_path}")


if __name__ == "__main__":
    main()
