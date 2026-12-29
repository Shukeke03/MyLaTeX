use std::fs;
use std::path::{Path, PathBuf};

use crate::models::{CompilerEngine, ProjectInfo, TemplateMeta};
use crate::project::open_project;

// =========================================================================
// Official Upstream Publisher & Conference Style Assets (Verbatim Unmodified)
// =========================================================================
const SN_JNL_CLS: &[u8] = include_bytes!("../official-templates/springer-nature/sn-jnl.cls");
const SN_NATURE_BST: &[u8] =
    include_bytes!("../official-templates/springer-nature/sn-nature.bst");
const SN_MATHPHYS_NUM_BST: &[u8] =
    include_bytes!("../official-templates/springer-nature/sn-mathphys-num.bst");
const SN_BASIC_BST: &[u8] = include_bytes!("../official-templates/springer-nature/sn-basic.bst");

const SCIENCE_SCICITE_STY: &[u8] = include_bytes!("../official-templates/science/scicite.sty");
const SCIENCE_BST: &[u8] = include_bytes!("../official-templates/science/Science.bst");

const NEURIPS_2025_STY: &[u8] = include_bytes!("../official-templates/neurips/neurips_2025.sty");

const ICML_2025_STY: &[u8] = include_bytes!("../official-templates/icml/icml2025.sty");
const ICML_2025_BST: &[u8] = include_bytes!("../official-templates/icml/icml2025.bst");

const ICLR_2026_STY: &[u8] =
    include_bytes!("../official-templates/iclr/iclr2026_conference.sty");
const ICLR_2026_BST: &[u8] =
    include_bytes!("../official-templates/iclr/iclr2026_conference.bst");
const ICLR_MATH_COMMANDS: &[u8] =
    include_bytes!("../official-templates/iclr/math_commands.tex");

const CVPR_STY: &[u8] = include_bytes!("../official-templates/cvpr/cvpr.sty");
const CVPR_BST: &[u8] = include_bytes!("../official-templates/cvpr/ieeenat_fullname.bst");

const ACL_STY: &[u8] = include_bytes!("../official-templates/acl/acl.sty");
const ACL_BST: &[u8] = include_bytes!("../official-templates/acl/acl_natbib.bst");

const AAAI_2026_STY: &[u8] = include_bytes!("../official-templates/aaai/aaai2026.sty");
const AAAI_2026_BST: &[u8] = include_bytes!("../official-templates/aaai/aaai2026.bst");

pub fn list_templates() -> Vec<TemplateMeta> {
    vec![
        TemplateMeta {
            id: "springer-nature".to_string(),
            name: "Springer Nature 官方期刊模板".to_string(),
            category: "Nature / Science".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 Springer Nature 官方 sn-jnl.cls (v3.1) 与 sn-nature/sn-mathphys-num/sn-basic.bst，直接用于 Nature Portfolio 与 Springer 全系期刊投稿。".to_string(),
            tags: vec!["官方原版".into(), "sn-jnl v3.1".into(), "Nature".into()],
            accent: "#b91c1c".to_string(),
        },
        TemplateMeta {
            id: "science".to_string(),
            name: "Science (AAAS) 官方期刊模板".to_string(),
            category: "Nature / Science".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 AAAS Science 官方 scicite.sty 与 Science.bst，遵循官方 12pt 版式、sciabstract 与 scilastnote 结构，适合 Science 主刊及子刊投稿。".to_string(),
            tags: vec!["官方原版".into(), "scicite.sty".into(), "AAAS".into()],
            accent: "#0f766e".to_string(),
        },
        TemplateMeta {
            id: "neurips".to_string(),
            name: "NeurIPS 2025 官方模板 (CCF-A · AI)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 media.neurips.cc 官方 neurips_2025.sty，支持匿名评审 / preprint / final 一键切换，多文件结构（sections/intro.tex + method.tex）。".to_string(),
            tags: vec!["官方原版".into(), "neurips_2025".into(), "CCF-A".into()],
            accent: "#4f46e5".to_string(),
        },
        TemplateMeta {
            id: "icml".to_string(),
            name: "ICML 2025 官方模板 (CCF-A · AI)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 media.icml.cc 官方 icml2025.sty 与 icml2025.bst，内置标准 \\icmltitle、\\icmlauthorlist、算法框与定理环境。".to_string(),
            tags: vec!["官方原版".into(), "icml2025".into(), "CCF-A".into()],
            accent: "#2563eb".to_string(),
        },
        TemplateMeta {
            id: "iclr".to_string(),
            name: "ICLR 2026 官方模板 (AI 顶会)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 ICLR/Master-Template 官方 iclr2026_conference.sty、iclr2026_conference.bst 与 math_commands.tex，一键切换匿名评审与终稿。".to_string(),
            tags: vec!["官方原版".into(), "iclr2026".into(), "AI".into()],
            accent: "#6366f1".to_string(),
        },
        TemplateMeta {
            id: "cvpr".to_string(),
            name: "CVPR / ICCV 官方模板 (CCF-A · CV)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 cvpr-org/author-kit 官方 cvpr.sty 与 ieeenat_fullname.bst，支持 [review] / [pagenumbers] / Camera-Ready 官方选项。".to_string(),
            tags: vec!["官方原版".into(), "cvpr.sty".into(), "CCF-A".into()],
            accent: "#0284c7".to_string(),
        },
        TemplateMeta {
            id: "acl".to_string(),
            name: "ACL / EMNLP 官方模板 (CCF-A · NLP)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 acl-org/acl-style-files 官方 acl.sty 与 acl_natbib.bst，适用于 ACL、EMNLP、NAACL、ARR 投稿，含 Limitations 与 Ethics 章节。".to_string(),
            tags: vec!["官方原版".into(), "acl.sty".into(), "CCF-A".into()],
            accent: "#7c3aed".to_string(),
        },
        TemplateMeta {
            id: "aaai".to_string(),
            name: "AAAI 2026 官方模板 (CCF-A · AI)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "原版内置 AAAI Press 官方 aaai2026.sty 与 aaai2026.bst，严格遵循 AAAI 禁用 hyperref 与字号规范，支持匿名投稿与终稿切换。".to_string(),
            tags: vec!["官方原版".into(), "aaai2026".into(), "CCF-A".into()],
            accent: "#d97706".to_string(),
        },
        TemplateMeta {
            id: "acm-sigconf".to_string(),
            name: "ACM 顶会 (SIGCOMM / SOSP / CHI)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "基于官方 CTAN acmart.cls (sigconf) 与 ACM-Reference-Format.bst，适用于 SIGCOMM、SOSP、SIGMOD、CCS、CHI、KDD、SIGGRAPH。".to_string(),
            tags: vec!["官方 CTAN".into(), "acmart.cls".into(), "CCF-A".into()],
            accent: "#0891b2".to_string(),
        },
        TemplateMeta {
            id: "springer-lncs".to_string(),
            name: "Springer LNCS (CRYPTO / CAV / ECCV)".to_string(),
            category: "CCF-A 顶会".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "基于官方 CTAN llncs.cls 与 splncs04.bst，适用于 CRYPTO、EUROCRYPT、CAV、ECCV、MICCAI 等 Springer 计算机顶级会议。".to_string(),
            tags: vec!["官方 CTAN".into(), "llncs.cls".into(), "CCF-A".into()],
            accent: "#059669".to_string(),
        },
        TemplateMeta {
            id: "ieee-tpami".to_string(),
            name: "IEEE TPAMI / TIP / TC / TON 顶刊".to_string(),
            category: "CCF-A 顶刊".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "基于官方 CTAN IEEEtran.cls (journal) 与 IEEEtran.bst，适用于 TPAMI、TIP、TC、TON、TIFS、TSE、TKDE 等 IEEE CCF-A 旗舰期刊。".to_string(),
            tags: vec!["官方 CTAN".into(), "IEEEtran.cls".into(), "CCF-A".into()],
            accent: "#1d4ed8".to_string(),
        },
        TemplateMeta {
            id: "elsevier-ai".to_string(),
            name: "Elsevier Artificial Intelligence 顶刊".to_string(),
            category: "CCF-A 顶刊".to_string(),
            engine: CompilerEngine::PdfLatex,
            description: "基于官方 CTAN elsarticle.cls 与 elsarticle-num.bst，适用于 Artificial Intelligence (AIJ) 等 Elsevier 顶级期刊投稿。".to_string(),
            tags: vec!["官方 CTAN".into(), "elsarticle.cls".into(), "CCF-A".into()],
            accent: "#ea580c".to_string(),
        },
    ]
}

fn default_folder_for_template(template_id: &str) -> &'static str {
    match template_id {
        "springer-nature" => "MyLaTeX-Springer-Nature",
        "science" => "MyLaTeX-Science-AAAS",
        "neurips" => "MyLaTeX-NeurIPS-2025",
        "icml" => "MyLaTeX-ICML-2025",
        "iclr" => "MyLaTeX-ICLR-2026",
        "cvpr" => "MyLaTeX-CVPR",
        "acl" => "MyLaTeX-ACL",
        "aaai" => "MyLaTeX-AAAI-2026",
        "acm-sigconf" => "MyLaTeX-ACM-SIGCONF",
        "springer-lncs" => "MyLaTeX-Springer-LNCS",
        "ieee-tpami" => "MyLaTeX-IEEE-TPAMI",
        "elsevier-ai" => "MyLaTeX-Elsevier-AIJ",
        _ => "MyLaTeX-Paper",
    }
}

fn write_asset(base_dir: &Path, rel: &str, bytes: &[u8]) -> Result<(), String> {
    let dest = base_dir.join(rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败 ({}): {}", rel, e))?;
    }
    fs::write(&dest, bytes).map_err(|e| format!("写入 {} 失败: {}", rel, e))
}

pub fn create_from_template(
    template_id: &str,
    target_dir: Option<String>,
) -> Result<ProjectInfo, String> {
    let base_dir = if let Some(custom) = target_dir.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        if let Some(stripped) = custom.strip_prefix("~/").or_else(|| custom.strip_prefix(r"~\")) {
            dirs::home_dir()
                .unwrap_or_else(std::env::temp_dir)
                .join(stripped)
        } else if custom == "~" {
            dirs::home_dir().unwrap_or_else(std::env::temp_dir)
        } else {
            PathBuf::from(custom)
        }
    } else {
        let docs = dirs::document_dir()
            .or_else(dirs::home_dir)
            .unwrap_or_else(std::env::temp_dir);
        let folder_name = default_folder_for_template(template_id);
        let mut candidate = docs.join("MyLaTeX").join(folder_name);
        let mut n = 2;
        while candidate.exists() {
            candidate = docs
                .join("MyLaTeX")
                .join(format!("{}-{}", folder_name, n));
            n += 1;
        }
        candidate
    };

    fs::create_dir_all(&base_dir).map_err(|e| format!("创建项目目录失败: {}", e))?;

    match template_id {
        "springer-nature" => {
            write_asset(&base_dir, "sn-jnl.cls", SN_JNL_CLS)?;
            write_asset(&base_dir, "sn-nature.bst", SN_NATURE_BST)?;
            write_asset(&base_dir, "sn-mathphys-num.bst", SN_MATHPHYS_NUM_BST)?;
            write_asset(&base_dir, "sn-basic.bst", SN_BASIC_BST)?;
            write_asset(&base_dir, "main.tex", SPRINGER_NATURE_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "science" => {
            write_asset(&base_dir, "scicite.sty", SCIENCE_SCICITE_STY)?;
            write_asset(&base_dir, "Science.bst", SCIENCE_BST)?;
            write_asset(&base_dir, "main.tex", SCIENCE_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "neurips" => write_neurips_multifile(&base_dir)?,
        "icml" => {
            write_asset(&base_dir, "icml2025.sty", ICML_2025_STY)?;
            write_asset(&base_dir, "icml2025.bst", ICML_2025_BST)?;
            write_asset(&base_dir, "main.tex", ICML_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "iclr" => {
            write_asset(&base_dir, "iclr2026_conference.sty", ICLR_2026_STY)?;
            write_asset(&base_dir, "iclr2026_conference.bst", ICLR_2026_BST)?;
            write_asset(&base_dir, "math_commands.tex", ICLR_MATH_COMMANDS)?;
            write_asset(&base_dir, "main.tex", ICLR_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "cvpr" => {
            write_asset(&base_dir, "cvpr.sty", CVPR_STY)?;
            write_asset(&base_dir, "ieeenat_fullname.bst", CVPR_BST)?;
            write_asset(&base_dir, "main.tex", CVPR_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "acl" => {
            write_asset(&base_dir, "acl.sty", ACL_STY)?;
            write_asset(&base_dir, "acl_natbib.bst", ACL_BST)?;
            write_asset(&base_dir, "main.tex", ACL_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "aaai" => {
            write_asset(&base_dir, "aaai2026.sty", AAAI_2026_STY)?;
            write_asset(&base_dir, "aaai2026.bst", AAAI_2026_BST)?;
            write_asset(&base_dir, "main.tex", AAAI_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "acm-sigconf" => {
            write_asset(&base_dir, "main.tex", ACM_SIGCONF_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "springer-lncs" => {
            write_asset(&base_dir, "main.tex", SPRINGER_LNCS_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "ieee-tpami" => {
            write_asset(&base_dir, "main.tex", IEEE_TPAMI_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        "elsevier-ai" => {
            write_asset(&base_dir, "main.tex", ELSEVIER_AI_MAIN_TEX.as_bytes())?;
            write_asset(&base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
        }
        _ => write_neurips_multifile(&base_dir)?,
    }

    open_project(&base_dir.to_string_lossy())
}

fn write_neurips_multifile(base_dir: &Path) -> Result<(), String> {
    write_asset(base_dir, "neurips_2025.sty", NEURIPS_2025_STY)?;
    write_asset(base_dir, "main.tex", NEURIPS_MAIN_TEX.as_bytes())?;
    write_asset(base_dir, "sections/intro.tex", NEURIPS_INTRO_TEX.as_bytes())?;
    write_asset(base_dir, "sections/method.tex", NEURIPS_METHOD_TEX.as_bytes())?;
    write_asset(base_dir, "references.bib", TOP_VENUE_BIB.as_bytes())?;
    Ok(())
}

const TOP_VENUE_BIB: &str = r#"@inproceedings{vaswani2017attention,
  title     = {Attention Is All You Need},
  author    = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N. and Kaiser, {\L}ukasz and Polosukhin, Illia},
  editor    = {Guyon, I. and Von Luxburg, U. and Bengio, S.},
  booktitle = {Advances in Neural Information Processing Systems (NeurIPS)},
  volume    = {30},
  pages     = {5998--6008},
  publisher = {Curran Associates, Inc.},
  address   = {Red Hook, NY, USA},
  year      = {2017}
}

@article{jumper2021alphafold,
  title   = {Highly accurate protein structure prediction with {AlphaFold}},
  author  = {Jumper, John and Evans, Richard and Pritzel, Alexander and Green, Tim and Figurnov, Michael and Ronneberger, Olaf and Tunyasuvunakool, Kathryn and Bates, Russ and {\v{Z}}{\'i}dek, Augustin and Potapenko, Anna and others},
  journal = {Nature},
  volume  = {596},
  number  = {7873},
  pages   = {583--589},
  year    = {2021}
}

@inproceedings{he2016resnet,
  title     = {Deep Residual Learning for Image Recognition},
  author    = {He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},
  editor    = {O'Conner, Lisa},
  booktitle = {Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages     = {770--778},
  publisher = {IEEE},
  address   = {Las Vegas, NV, USA},
  year      = {2016}
}

@article{lecun2015deep,
  title   = {Deep learning},
  author  = {LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey},
  journal = {Nature},
  volume  = {521},
  number  = {7553},
  pages   = {436--444},
  year    = {2015}
}
"#;

const SPRINGER_NATURE_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official Springer Nature LaTeX Template (sn-jnl.cls v3.1, Dec 2024)
% Options:
%   sn-nature       -> Nature Portfolio journals (uses sn-nature.bst)
%   sn-mathphys-num -> Math & Physical Sciences numbered (uses sn-mathphys-num.bst)
%   sn-basic        -> Basic Springer Nature style (uses sn-basic.bst)
%   Add `referee` for double-spacing or `lineno` for margin line numbers.
\documentclass[pdflatex,sn-nature]{sn-jnl}

\usepackage{graphicx}
\usepackage{multirow}
\usepackage{amsmath,amssymb,amsfonts}
\usepackage{amsthm}
\usepackage{mathrsfs}
\usepackage[title]{appendix}
\usepackage{xcolor}
\usepackage{textcomp}
\usepackage{manyfoot}
\usepackage{booktabs}
\usepackage{algorithm}
\usepackage{algorithmicx}
\usepackage{algpseudocode}
\usepackage{listings}

\theoremstyle{thmstyleone}
\newtheorem{theorem}{Theorem}
\newtheorem{proposition}[theorem]{Proposition}

\raggedbottom

\begin{document}

\title[Scalable Structural Reasoning]{Scalable Structural Reasoning for Scientific Foundation Models}

\author*[1]{\fnm{Alice} \sur{Zhang}}\email{alice.zhang@example.edu}
\author[1,2]{\fnm{Bob} \sur{Chen}}\email{bob.chen@example.edu}
\equalcont{These authors contributed equally to this work.}
\author*[2]{\fnm{Carol} \sur{Lin}}\email{carol.lin@example.org}

\affil*[1]{\orgdiv{Department of Computer Science}, \orgname{Example University}, \orgaddress{\city{Cambridge}, \state{MA}, \country{USA}}}
\affil[2]{\orgdiv{Institute for Interdisciplinary Sciences}, \orgname{Example Research Center}, \orgaddress{\city{London}, \country{UK}}}

\abstract{Modern scientific discovery increasingly relies on foundation models capable of integrating multi-modal experimental observations with physical symmetries~\cite{jumper2021alphafold,lecun2015deep}. Here we present a unified equivariant attention framework that learns compact latent dynamics directly from sparse measurements while preserving conservation laws. Across benchmark evaluations, our approach reduces prediction error by 28.4\% while requiring substantially fewer parameters than standard Transformer baselines~\cite{vaswani2017attention}.}

\keywords{Scientific foundation models, Equivariant attention, Structural reasoning, Deep learning}

\maketitle

\section{Introduction}\label{sec:intro}
Deep learning has transformed structural biology, materials discovery, and visual perception~\cite{lecun2015deep,jumper2021alphafold,he2016resnet}. However, generalizing across out-of-distribution experimental regimes remains challenging when physical symmetries are only softly enforced during training.

\section{Results}\label{sec:results}
Given an observed system state $\mathbf{X} \in \mathbb{R}^{N \times d}$, our equivariant operator updates latent representations via
\begin{equation}\label{eq:sn-operator}
\mathbf{H}^{(\ell+1)} = \mathbf{H}^{(\ell)} + \operatorname{Softmax}\!\left(\frac{\mathbf{Q}^{(\ell)}(\mathbf{K}^{(\ell)})^\top}{\sqrt{d_k}} + \mathbf{\Phi}(\mathbf{D})\right)\mathbf{V}^{(\ell)},
\end{equation}
where $\mathbf{\Phi}(\mathbf{D})$ encodes pairwise geometric invariants. Quantitative comparisons across scientific benchmarks are reported in Table~\ref{tab:sn-results}.

\begin{table}[h]
\caption{Benchmark comparison across scientific modeling tasks (mean $\pm$ s.d. over five seeds).}\label{tab:sn-results}
\begin{tabular*}{\textwidth}{@{\extracolsep\fill}lccc}
\toprule
Method & Molecular RMSE $\downarrow$ & Fluid Error (\%) $\downarrow$ & Params (M) \\
\midrule
ResNet Baseline~\cite{he2016resnet} & $0.148 \pm 0.004$ & $6.42 \pm 0.18$ & 44.6 \\
Standard Transformer~\cite{vaswani2017attention} & $0.112 \pm 0.003$ & $4.85 \pm 0.14$ & 86.2 \\
\textbf{Equivariant Attention (Ours)} & $\mathbf{0.080 \pm 0.002}$ & $\mathbf{3.12 \pm 0.09}$ & \textbf{12.4} \\
\botrule
\end{tabular*}
\end{table}

\section{Methods}\label{sec:methods}
All models were trained using AdamW with cosine learning-rate decay ($\eta_{\max} = 3 \times 10^{-4}$, weight decay $10^{-2}$) for 200 epochs.

\section*{Declarations}
\begin{itemize}
\item \textbf{Funding:} This research received no external commercial funding.
\item \textbf{Conflict of interest:} The authors declare no competing interests.
\item \textbf{Data availability:} Processed benchmark datasets are publicly archived.
\end{itemize}

\bibliography{references}
\end{document}
"#;

const SCIENCE_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official AAAS Science LaTeX Template (scicite.sty + Science.bst)
\documentclass[12pt]{article}

\usepackage{scicite}
\usepackage{times}
\usepackage{amsmath,amssymb}
\usepackage{booktabs}
\usepackage{url}

\topmargin 0.0cm
\oddsidemargin 0.2cm
\textwidth 16cm
\textheight 21cm
\footskip 1.0cm

\newenvironment{sciabstract}{%
\begin{quote} \bf}
{\end{quote}}

\renewcommand\refname{References and Notes}

\newcounter{lastnote}
\newenvironment{scilastnote}{%
\setcounter{lastnote}{\value{enumiv}}%
\addtocounter{lastnote}{+1}%
\begin{list}%
{\arabic{lastnote}.}
{\setlength{\leftmargin}{.22in}}
{\setlength{\labelsep}{.5em}}}
{\end{list}}

\title{Emergent Generalization in Physics-Guided Neural Architectures}

\author{
Alice Zhang,$^{1\ast}$ Bob Chen,$^{1}$ Carol Lin$^{2}$\\
\\
\normalsize{$^{1}$School of Engineering and Applied Sciences, Example University, Cambridge, MA, USA}\\
\normalsize{$^{2}$Department of Physics, Example Institute of Technology, Zurich, Switzerland}\\
\\
\normalsize{$^\ast$To whom correspondence should be addressed; E-mail: alice.zhang@example.edu.}
}

\date{}

\begin{document}

\baselineskip24pt
\maketitle

\begin{sciabstract}
Predicting multi-scale physical dynamics from limited experimental trajectories remains a central challenge across the natural sciences. We introduce a continuous-time attention architecture that couples spectral conservation constraints with hierarchical message passing. On structural biology and dynamical benchmarks, the framework achieves state-of-the-art rollout accuracy while reducing required training trajectories by 70\%.
\end{sciabstract}

\section*{Introduction}
Recent advances in deep representation learning have yielded breakthroughs across protein structure prediction and visual recognition~\cite{jumper2021alphafold,lecun2015deep,he2016resnet}. Let $\mathbf{z}(t) \in \mathbb{R}^{d}$ denote a latent physical trajectory governed by
\begin{equation}\label{eq:science-ode}
\frac{\mathrm{d}\mathbf{z}(t)}{\mathrm{d}t} = \mathcal{F}_\theta(\mathbf{z}(t), \mathbf{u}(t)) - \gamma \nabla_{\mathbf{z}} \mathcal{E}(\mathbf{z}(t)),
\end{equation}
where $\mathcal{E}$ denotes a learned Lyapunov energy functional. As summarized in Table~\ref{tab:science-main}, incorporating energy-guided regularization consistently improves long-horizon rollout fidelity over unconstrained sequence models~\cite{vaswani2017attention}.

\begin{table}[h]
\centering
\baselineskip14pt
\caption{\textbf{Long-horizon rollout error across physical benchmarks.}}
\label{tab:science-main}
\begin{tabular}{@{}lcc@{}}
\toprule
Model & 100-step MSE ($\times 10^{-3}$) & Energy Drift (\%) \\
\midrule
Transformer~\cite{vaswani2017attention} & 4.92 & 8.40 \\
Residual Network~\cite{he2016resnet} & 6.18 & 11.25 \\
\textbf{Physics-Guided Attention (Ours)} & \textbf{1.34} & \textbf{0.62} \\
\bottomrule
\end{tabular}
\end{table}

\bibliography{references}
\bibliographystyle{Science}

\begin{scilastnote}
\item We thank colleagues in the Scientific Computing Group for helpful discussions and benchmark verification.
\end{scilastnote}
\end{document}
"#;

const NEURIPS_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official NeurIPS 2025 LaTeX Template (neurips_2025.sty)
\documentclass{article}

% Submission options:
%   \usepackage{neurips_2025}           % Double-blind review submission
%   \usepackage[preprint]{neurips_2025} % arXiv / preprint with author names
%   \usepackage[final]{neurips_2025}    % Camera-ready version
\usepackage[preprint]{neurips_2025}

\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{hyperref}
\usepackage{url}
\usepackage{booktabs}
\usepackage{amsfonts,amsmath,amsthm}
\usepackage{nicefrac}
\usepackage{microtype}
\usepackage{xcolor}
\usepackage[ruled,vlined]{algorithm2e}

\newtheorem{theorem}{Theorem}
\newtheorem{proposition}{Proposition}

\title{Structured Sparse Attention for Long-Context Reasoning}

\author{%
  Alice Zhang\thanks{Correspondence to \texttt{alice.zhang@example.edu}.} \\
  Department of Computer Science \\
  Example University \\
  \texttt{alice.zhang@example.edu} \\
  \And
  Bob Chen \\
  Department of Computer Science \\
  Example University \\
  \texttt{bob.chen@example.edu} \\
  \And
  Carol Lin \\
  Example AI Research \\
  \texttt{carol.lin@example.org} \\
}

\begin{document}
\maketitle

\begin{abstract}
Scaling Transformer architectures to ultra-long contexts is bottlenecked by the quadratic complexity of dense self-attention~\cite{vaswani2017attention}. We introduce \textbf{BlockRoute}, a differentiable sparse attention mechanism that dynamically routes queries to salient key-value blocks in sub-quadratic time. Across language modeling and long-range retrieval benchmarks, BlockRoute matches dense attention accuracy while achieving a $3.4\times$ wall-clock speedup at 128K sequence length.
\end{abstract}

\input{sections/intro}
\input{sections/method}

\section{Limitations and Broader Impact}
While BlockRoute substantially lowers inference latency and memory usage, sparse routing hyperparameters may require recalibration on highly non-stationary streams. Lowering compute footprints contributes positively to sustainable deployment of large-scale models.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
"#;

const NEURIPS_INTRO_TEX: &str = r#"\section{Introduction}\label{sec:intro}
Transformer models~\cite{vaswani2017attention} have emerged as the universal backbone for foundation models across text, vision, and scientific computing~\cite{lecun2015deep,jumper2021alphafold}. Despite remarkable empirical performance, dense scaled dot-product attention incurs $O(L^2 d)$ time and $O(L^2)$ memory with respect to sequence length $L$.

In Section~\ref{sec:method}, we formulate our block-sparse routing objective and prove that its expected approximation error decays exponentially with top-$k$ capacity. Our primary contributions are threefold:
\begin{itemize}
  \item A hardware-aware block routing operator compatible with fused GPU kernels;
  \item Theoretical approximation bounds established in Theorem~\ref{thm:approx};
  \item Comprehensive empirical validation demonstrating $3.4\times$ acceleration without accuracy degradation.
\end{itemize}
"#;

const NEURIPS_METHOD_TEX: &str = r#"\section{Methodology}\label{sec:method}
Let $\mathbf{Q}, \mathbf{K}, \mathbf{V} \in \mathbb{R}^{L \times d}$ denote query, key, and value matrices partitioned into $B = L / b$ contiguous blocks. For each query block $i$, we select the active index set $\mathcal{S}_i = \operatorname{TopK}(\mathbf{q}_i^\top \bar{\mathbf{K}}, k)$ and compute:
\begin{equation}\label{eq:blockroute}
\mathbf{O}_i = \sum_{j \in \mathcal{S}_i} \operatorname{Softmax}\!\left(\frac{\mathbf{Q}_i \mathbf{K}_j^\top}{\sqrt{d}}\right)\mathbf{V}_j.
\end{equation}

\begin{theorem}\label{thm:approx}
If the attention weight distribution satisfies sub-exponential tail decay with rate $\alpha > 0$, then selecting $k = O(\alpha^{-1} \log(1/\varepsilon))$ key blocks guarantees $\|\mathbf{O}_i - \mathbf{O}_i^{\mathrm{dense}}\|_F \le \varepsilon \|\mathbf{V}\|_F$.
\end{theorem}

\begin{algorithm}[h]
\caption{BlockRoute Forward Pass}
\label{alg:blockroute}
\KwIn{Queries $\mathbf{Q}$, Keys $\mathbf{K}$, Values $\mathbf{V}$, block size $b$, top-$k$ budget $k$}
\KwOut{Output tensor $\mathbf{O}$}
Compute block summaries $\bar{\mathbf{K}}_j \leftarrow \frac{1}{b}\sum_{t \in \mathcal{B}_j} \mathbf{K}_t$\;
\For{each query block $i \in \{1,\dots,B\}$}{
  Select active blocks $\mathcal{S}_i \leftarrow \operatorname{TopK}(\bar{\mathbf{Q}}_i \bar{\mathbf{K}}^\top, k)$\;
  Evaluate Eq.~\eqref{eq:blockroute} over $j \in \mathcal{S}_i$\;
}
\Return{$\mathbf{O}$}
\end{algorithm}

\section{Experiments}\label{sec:exp}
Table~\ref{tab:neurips-main} compares BlockRoute against dense self-attention and residual convolutional baselines~\cite{he2016resnet} on 64K-token modeling.

\begin{table}[h]
\centering
\caption{Perplexity (PPL) and throughput on 64K long-context evaluation.}
\label{tab:neurips-main}
\begin{tabular}{@{}lccc@{}}
\toprule
Method & Validation PPL $\downarrow$ & Latency (ms) $\downarrow$ & Peak VRAM (GB) $\downarrow$ \\
\midrule
Dense Transformer~\cite{vaswani2017attention} & 11.42 & 418.0 & 46.2 \\
Sliding Window ($w=4096$) & 12.15 & 152.4 & 18.9 \\
\textbf{BlockRoute (Ours)} & \textbf{11.39} & \textbf{121.6} & \textbf{16.4} \\
\bottomrule
\end{tabular}
\end{table}
"#;

const ICML_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official ICML 2025 LaTeX Template (icml2025.sty + icml2025.bst)
\documentclass{article}

\usepackage{microtype}
\usepackage{graphicx}
\usepackage{subfigure}
\usepackage{booktabs}
\usepackage{hyperref}

\newcommand{\theHalgorithm}{\arabic{algorithm}}

% Remove [accepted] for blind submission:
\usepackage[accepted]{icml2025}

\usepackage{amsmath}
\usepackage{amssymb}
\usepackage{mathtools}
\usepackage{amsthm}
\usepackage[capitalize,noabbrev]{cleveref}

\theoremstyle{plain}
\newtheorem{theorem}{Theorem}[section]
\newtheorem{lemma}[theorem]{Lemma}

\icmltitlerunning{Provable Variance Reduction for Decentralized Diffusion Sampling}

\begin{document}

\twocolumn[
\icmltitle{Provable Variance Reduction for Decentralized Diffusion Sampling}

\begin{icmlauthorlist}
\icmlauthor{Alice Zhang}{eu}
\icmlauthor{Bob Chen}{eu}
\icmlauthor{Carol Lin}{mli}
\end{icmlauthorlist}

\icmlaffiliation{eu}{Department of Computer Science, Example University, Cambridge, MA, USA}
\icmlaffiliation{mli}{Example Machine Learning Institute, Zurich, Switzerland}

\icmlcorrespondingauthor{Alice Zhang}{alice.zhang@example.edu}

\icmlkeywords{Diffusion Models, Variance Reduction, Generative Modeling, ICML}

\vskip 0.3in
]

\printAffiliationsAndNotice{}

\begin{abstract}
Score-based generative models achieve high fidelity but suffer from high sampling latency when discretized with few reverse steps. We propose a control-variate sampler that provably reduces discretization variance under smooth score bounds, cutting sampling steps by $3\times$ with identical FID.
\end{abstract}

\section{Introduction}
Deep generative modeling has rapidly progressed alongside large-scale representation learning~\citep{lecun2015deep,vaswani2017attention}. Yet stochastic reverse-time integration remains computationally demanding in latency-sensitive deployments.

\section{Control-Variate Reverse Sampler}
Consider the reverse SDE $\mathrm{d}\mathbf{x}_t = [f(\mathbf{x}_t,t) - g(t)^2 s_\theta(\mathbf{x}_t,t)]\,\mathrm{d}t + g(t)\,\mathrm{d}\bar{\mathbf{w}}_t$. We introduce an antithetic drift correction:
\begin{equation}\label{eq:icml-step}
\mathbf{x}_{t-\Delta t} = \mathbf{x}_t - \Delta t\Bigl(s_\theta(\mathbf{x}_t,t) + \beta_t \Delta s_\theta(\mathbf{x}_t)\Bigr) + \sqrt{\Delta t}\,\boldsymbol{\epsilon}_t.
\end{equation}

\begin{theorem}
Suppose $s_\theta$ is $L$-Lipschitz. Setting $\beta_t = \frac{1}{2}$ reduces one-step local truncation variance from $O(\Delta t^2)$ to $O(\Delta t^3)$.
\end{theorem}

\begin{algorithm}[tb]
\caption{Variance-Reduced Diffusion Sampler}
\label{alg:icml}
\begin{algorithmic}
  \STATE {\bfseries Input:} Noise $\mathbf{x}_T \sim \mathcal{N}(\mathbf{0}, \mathbf{I})$, steps $N$
  \FOR{$k = N$ {\bfseries down to} $1$}
    \STATE Evaluate score $s_k \leftarrow s_\theta(\mathbf{x}_{t_k}, t_k)$
    \STATE Update $\mathbf{x}_{t_{k-1}}$ via Eq.~\eqref{eq:icml-step}
  \ENDFOR
  \STATE {\bfseries Return:} $\mathbf{x}_0$
\end{algorithmic}
\end{algorithm}

\section{Empirical Evaluation}
Table~\ref{tab:icml-fid} summarizes image synthesis quality across step budgets.

\begin{table}[t]
\caption{FID ($\downarrow$) on ImageNet-$256\times 256$ under varying NFEs.}
\label{tab:icml-fid}
\vskip 0.1in
\begin{center}
\begin{small}
\begin{tabular}{lcccr}
\toprule
Sampler & NFE=10 & NFE=20 & NFE=50 \\
\midrule
Euler-Maruyama & 18.42 & 8.91 & 4.12 \\
DDIM & 9.84 & 5.21 & 3.45 \\
\textbf{VR-Sampler (Ours)} & \textbf{5.63} & \textbf{3.48} & \textbf{2.94} \\
\bottomrule
\end{tabular}
\end{small}
\end{center}
\end{table}

\bibliography{references}
\bibliographystyle{icml2025}
\end{document}
"#;

const ICLR_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official ICLR 2026 LaTeX Template (iclr2026_conference.sty + iclr2026_conference.bst)
\documentclass{article}
\usepackage{iclr2026_conference,times}

% Official Deep Learning Book math macros
\input{math_commands.tex}

\usepackage{hyperref}
\usepackage{url}
\usepackage{booktabs}
\usepackage{amsmath,amssymb}

% Uncomment for camera-ready / preprint; comment out for double-blind review:
\iclrfinalcopy

\title{Spectral Representation Alignment for Multimodal World Models}

\author{Alice Zhang \& Bob Chen \\
Department of Computer Science, Example University \\
\texttt{\{alice.zhang, bob.chen\}@example.edu} \\
\And
Carol Lin \\
Example AI Institute \\
\texttt{carol.lin@example.org}
}

\begin{document}
\maketitle

\begin{abstract}
Learning unified latent dynamics across visual and symbolic observations remains difficult when modalities exhibit disparate temporal frequencies. We introduce \textbf{SpecAlign}, a spectral contrastive objective that aligns cross-modal world-model trajectories in frequency space. Across control and video prediction benchmarks, SpecAlign improves long-horizon rollout accuracy by 19.4\% over Transformer baselines~\citep{vaswani2017attention}.
\end{abstract}

\section{Introduction}
Foundation models built upon attention and deep residual networks~\citep{vaswani2017attention,he2016resnet} have dramatically advanced representation learning~\citep{lecun2015deep}. Yet maintaining coherent latent dynamics over extended horizons requires preserving spectral structure across modalities.

\section{Spectral Alignment Objective}
Given paired latent embeddings $\vx_t, \vz_t \in \mathbb{R}^d$, we minimize the cross-spectral divergence:
\begin{equation}\label{eq:iclr-obj}
\mathcal{L}_{\mathrm{spec}} = \mathbb{E}\!\left[\bigl\|\mathcal{F}(\vx_{1:T}) - \mathbf{W}_\theta \mathcal{F}(\vz_{1:T})\bigr\|_2^2\right] + \lambda \mathcal{L}_{\mathrm{pred}}.
\end{equation}

\section{Experiments}
Table~\ref{tab:iclr-eval} summarizes multimodal rollout fidelity across three benchmark suites.

\begin{table}[h]
\caption{Long-horizon prediction MSE ($\downarrow$) and Representation Alignment Score ($\uparrow$).}
\label{tab:iclr-eval}
\begin{center}
\begin{tabular}{@{}lcc@{}}
\toprule
Method & Rollout MSE $\downarrow$ & Alignment Score $\uparrow$ \\
\midrule
Standard Transformer~\citep{vaswani2017attention} & 0.084 & 74.2 \\
ResNet World Model~\citep{he2016resnet} & 0.097 & 71.0 \\
\textbf{SpecAlign (Ours)} & \textbf{0.058} & \textbf{86.5} \\
\bottomrule
\end{tabular}
\end{center}
\end{table}

\bibliography{references}
\bibliographystyle{iclr2026_conference}
\end{document}
"#;

const CVPR_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official CVPR / ICCV LaTeX Author Kit (cvpr.sty + ieeenat_fullname.bst)
\documentclass[10pt,twocolumn,letterpaper]{article}

% PAPER TYPE:
% \usepackage{cvpr}              % Camera-ready version
% \usepackage[review]{cvpr}      % Anonymous review version with line numbers
\usepackage[pagenumbers]{cvpr}   % Preprint / arXiv version with page numbers

\usepackage{amsmath,amssymb}
\usepackage{booktabs}
\usepackage{multirow}
\usepackage{xcolor}
\definecolor{cvprblue}{rgb}{0.21,0.49,0.74}
\usepackage[pagebackref,breaklinks,colorlinks,allcolors=cvprblue]{hyperref}

\def\paperID{*****}
\def\confName{CVPR}
\def\confYear{2026}

\title{Geometry-Aware 3D Gaussian Tokens for Monocular Scene Understanding}

\author{Alice Zhang\\
Example University\\
{\tt\small alice.zhang@example.edu}
\and
Bob Chen\\
Example Vision Lab\\
{\tt\small bob.chen@example.org}
}

\begin{document}
\maketitle

\begin{abstract}
Recovering metric 3D geometry and fine-grained semantics from a single RGB image remains challenging under severe occlusion. We present \textbf{GaussToken}, a hybrid vision backbone that lifts multi-scale image features~\cite{he2016resnet} into anisotropic 3D Gaussian primitives refined via cross-view attention~\cite{vaswani2017attention}. On indoor and outdoor benchmarks, GaussToken improves mIoU by +3.2 points while running at 48 FPS on a single GPU.
\end{abstract}

\section{Introduction}
Deep convolutional and Transformer architectures have established strong baselines across 2D recognition~\cite{he2016resnet,vaswani2017attention}. Extending these representations to coherent 3D scene understanding requires coupling appearance cues with projective geometry.

\section{Method}
Each scene token $g_i = (\boldsymbol{\mu}_i, \boldsymbol{\Sigma}_i, \mathbf{f}_i)$ stores a 3D mean $\boldsymbol{\mu}_i \in \mathbb{R}^3$, covariance $\boldsymbol{\Sigma}_i \succ 0$, and semantic descriptor $\mathbf{f}_i \in \mathbb{R}^d$. The composite training objective balances photometric rendering and metric depth consistency:
\begin{equation}\label{eq:cvpr-loss}
\mathcal{L} = \mathcal{L}_{\mathrm{rgb}} + \lambda_{\mathrm{depth}}\|\hat{D} - D^*\|_1 + \lambda_{\mathrm{seg}}\mathcal{L}_{\mathrm{CE}}(\hat{Y}, Y^*).
\end{equation}

\section{Experiments}
We report quantitative comparisons and ablations on ScanNet-v2 in Table~\ref{tab:cvpr-ablation}.

\begin{table}[t]
\centering
\caption{Quantitative comparison and ablation study on ScanNet-v2 validation split.}
\label{tab:cvpr-ablation}
\small
\begin{tabular}{@{}lccc@{}}
\toprule
Method & AbsRel $\downarrow$ & mIoU (\%) $\uparrow$ & FPS $\uparrow$ \\
\midrule
ResNet-50 + FPN~\cite{he2016resnet} & 0.089 & 66.4 & 52 \\
ViT-Base~\cite{vaswani2017attention} & 0.074 & 70.1 & 31 \\
\midrule
GaussToken (w/o $\mathcal{L}_{\mathrm{depth}}$) & 0.068 & 71.8 & 48 \\
\textbf{GaussToken (Full)} & \textbf{0.056} & \textbf{73.3} & \textbf{48} \\
\bottomrule
\end{tabular}
\end{table}

\section{Conclusion}
GaussToken bridges 2D visual encoders and explicit 3D scene primitives, yielding accurate real-time monocular reconstruction and semantic parsing.

{
\small
\bibliographystyle{ieeenat_fullname}
\bibliography{references}
}
\end{document}
"#;

const ACL_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official *ACL / ARR LaTeX Template (acl.sty + acl_natbib.bst)
\documentclass[11pt]{article}

% Switch between [review] (anonymous), [preprint], and [final] (camera-ready):
\usepackage[preprint]{acl}

\usepackage{times}
\usepackage{latexsym}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{microtype}
\usepackage{inconsolata}
\usepackage{graphicx}
\usepackage{amsmath}
\usepackage{booktabs}

\title{Verifiable Chain-of-Evidence Decoding for Grounded Multilingual QA}

\author{Alice Zhang \and Bob Chen \\
  School of Informatics, Example University \\
  \texttt{\{alice.zhang, bob.chen\}@example.edu} \\\And
  Carol Lin \\
  Example NLP Group \\
  \texttt{carol.lin@example.org} \\}

\begin{document}
\maketitle

\begin{abstract}
Large language models frequently produce fluent yet ungrounded citations in cross-lingual retrieval-augmented generation. We propose \textbf{CiteVerify}, a constrained decoding objective that aligns every generated claim span with retrieved document spans via calibrated entailment scores. Evaluated across 12 languages, CiteVerify improves citation precision by +14.6 F1 while preserving end-task answer accuracy.
\end{abstract}

\section{Introduction}
Attention-based neural language models~\citep{vaswani2017attention} excel at open-domain synthesis, yet factual attribution remains fragile across low-resource languages~\citep{lecun2015deep}.

\section{Grounded Decoding Formulation}
At decoding step $t$, given retrieved evidence set $\mathcal{D}$, we re-weight next-token log-probabilities by a span-level verification reward $r_\phi(y_{\le t}, \mathcal{D})$:
\begin{equation}\label{eq:acl-decode}
\tilde{p}(y_t \mid y_{<t}, \mathcal{D}) \propto p_\theta(y_t \mid y_{<t}, \mathcal{D}) \exp\!\bigl(\alpha\, r_\phi(y_{\le t}, \mathcal{D})\bigr).
\end{equation}

\section{Results}
Table~\ref{tab:acl-results} reports answer exact match (EM) and citation precision/recall averaged across 12 languages.

\begin{table}[t]
\centering
\small
\begin{tabular}{@{}lccc@{}}
\toprule
System & EM $\uparrow$ & Cite-P $\uparrow$ & Cite-F1 $\uparrow$ \\
\midrule
Standard RAG & 61.2 & 58.4 & 56.9 \\
Post-hoc Attribution & 61.2 & 66.8 & 64.1 \\
\textbf{CiteVerify (Ours)} & \textbf{63.5} & \textbf{74.1} & \textbf{71.5} \\
\bottomrule
\end{tabular}
\caption{Multilingual grounded QA results averaged across 12 languages.}
\label{tab:acl-results}
\end{table}

\section*{Limitations}
Our entailment verifier requires an extra forward pass per candidate span, increasing decoding latency by roughly 18\% compared to greedy decoding.

\section*{Ethics Statement}
All evaluation benchmarks are derived from publicly licensed corpora with no personally identifiable information.

\bibliography{references}
\end{document}
"#;

const AAAI_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official AAAI 2026 LaTeX Template (aaai2026.sty + aaai2026.bst)
% Note: AAAI strictly prohibits loading hyperref!
\documentclass[letterpaper]{article}
% Add [submission] option for anonymous review:
\usepackage{aaai2026}
\usepackage{times}
\usepackage{helvet}
\usepackage{courier}
\usepackage[hyphens]{url}
\usepackage{graphicx}
\urlstyle{rm}
\def\UrlFont{\rm}
\usepackage{natbib}
\usepackage{caption}
\usepackage{amsmath,amssymb}
\usepackage{booktabs}
\usepackage{algorithm}
\usepackage{algorithmic}

\frenchspacing
\setlength{\pdfpagewidth}{8.5in}
\setlength{\pdfpageheight}{11in}
\setcounter{secnumdepth}{1}

\title{Neuro-Symbolic Planning Under Partial Observability}
\author{
    Alice Zhang\textsuperscript{\rm 1},
    Bob Chen\textsuperscript{\rm 1},
    Carol Lin\textsuperscript{\rm 2}
}
\affiliations{
    \textsuperscript{\rm 1}Department of Computer Science, Example University\\
    \textsuperscript{\rm 2}Center for Autonomous Intelligence\\
    alice.zhang@example.edu, bob.chen@example.edu, carol.lin@example.org
}

\begin{document}
\maketitle

\begin{abstract}
Combining neural perception with symbolic search enables reliable long-horizon planning in partially observable environments. We present \textbf{SymBelief}, a belief-space planner that amortizes symbolic precondition verification through a learned Transformer heuristic~\citep{vaswani2017attention}. Across four robotic manipulation domains, SymBelief solves 94.2\% of out-of-distribution tasks while reducing node expansions by $6.8\times$.
\end{abstract}

\section{Introduction}
Purely neural policies struggle to satisfy hard logical constraints over long horizons~\citep{lecun2015deep}, whereas classical planners degrade under noisy perceptual inputs.

\section{Belief-Space Neuro-Symbolic Search}
Given belief state $b_t$ and action $a$, our admissible heuristic minimizes expected cost-to-go:
\begin{equation}\label{eq:aaai-bellman}
V^*(b_t) = \min_{a \in \mathcal{A}(b_t)} \left[ c(b_t, a) + \gamma \mathbb{E}_{o \sim P(\cdot \mid b_t, a)} V^*\bigl(\tau(b_t, a, o)\bigr) \right].
\end{equation}

\begin{algorithm}[tb]
\caption{SymBelief Heuristic Search}
\label{alg:aaai}
\begin{algorithmic}[1]
  \STATE \textbf{Input:} Initial belief $b_0$, goal predicate $\mathcal{G}$
  \STATE Initialize priority queue $\mathcal{Q} \leftarrow \{(b_0, 0)\}$
  \WHILE{$\mathcal{Q}$ is non-empty}
    \STATE Pop $b \leftarrow \arg\min_{b' \in \mathcal{Q}} [g(b') + h_\theta(b')]$
    \IF{$b \models \mathcal{G}$} \STATE \textbf{return} reconstructed plan \ENDIF
    \STATE Expand symbolically valid actions $a \in \mathcal{A}(b)$
  \ENDWHILE
\end{algorithmic}
\end{algorithm}

\section{Experimental Results}
Table~\ref{tab:aaai-bench} demonstrates substantial gains in both success rate and search efficiency.

\begin{table}[t]
\centering
\small
\begin{tabular}{@{}lccc@{}}
\toprule
Planner & Success (\%) & Expanded Nodes & Time (s) \\
\midrule
POMCP & 71.5 & 14,820 & 9.4 \\
Neural Policy Only & 64.0 & --- & 0.3 \\
\textbf{SymBelief (Ours)} & \textbf{94.2} & \textbf{2,180} & \textbf{1.1} \\
\bottomrule
\end{tabular}
\caption{Long-horizon manipulation benchmark averaged over 200 unseen episodes.}
\label{tab:aaai-bench}
\end{table}

\bibliography{references}
\end{document}
"#;

const ACM_SIGCONF_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official ACM Master Article Template (acmart.cls + ACM-Reference-Format.bst)
\documentclass[sigconf,nonacm]{acmart}

\usepackage{booktabs}
\usepackage{amsmath}

\begin{document}

\title{Low-Latency Deterministic Scheduling for Disaggregated GPU Clusters}

\author{Alice Zhang}
\affiliation{%
  \institution{Example University}
  \city{Cambridge}
  \state{MA}
  \country{USA}
}
\email{alice.zhang@example.edu}

\author{Bob Chen}
\affiliation{%
  \institution{Example Systems Research}
  \city{San Francisco}
  \state{CA}
  \country{USA}
}
\email{bob.chen@example.org}

\begin{abstract}
Modern foundation-model serving splits prefill and decode phases across heterogeneous accelerator pools, creating tail-latency spikes under bursty workloads. We present \textbf{ChronosKV}, a deterministic micro-batch scheduler that co-designs RDMA KV-cache migration with congestion-aware flow pacing. Deployed on a 64-GPU testbed, ChronosKV cuts p99 time-to-first-token by 47\% while raising cluster goodput by $1.85\times$.
\end{abstract}

\begin{CCSXML}
<ccs2012>
 <concept>
  <concept_id>10010520.10010521.10010537</concept_id>
  <concept_desc>Computer systems organization~Distributed architectures</concept_desc>
  <concept_significance>500</concept_significance>
 </concept>
</ccs2012>
\end{CCSXML}

\ccsdesc[500]{Computer systems organization~Distributed architectures}
\keywords{Disaggregated Inference, RDMA, Deterministic Scheduling, GPU Clusters}

\maketitle

\section{Introduction}
Serving large Transformer models~\cite{vaswani2017attention} at interactive service-level objectives requires balancing compute-bound prefill bursts against memory-bandwidth-bound token decoding.

\section{System Design}
ChronosKV formulates request placement as a convex latency-minimization problem over accelerator pool $\mathcal{P}$:
\begin{equation}\label{eq:acm-sched}
\min_{\mathbf{x}} \sum_{r \in \mathcal{R}} w_r \Bigl(T_{\mathrm{prefill}}(r, x_r) + T_{\mathrm{kv}}(r, x_r) + T_{\mathrm{queue}}(x_r)\Bigr).
\end{equation}

\section{Evaluation}
Table~\ref{tab:acm-eval} compares tail latency and cluster goodput on production traces.

\begin{table}[t]
\caption{Serving performance on 64-GPU cluster trace (120 req/s).}
\label{tab:acm-eval}
\begin{tabular}{lccc}
\toprule
Scheduler & p50 TTFT (ms) & p99 TTFT (ms) & Goodput (tok/s) \\
\midrule
FCFS Baseline & 142 & 890 & 18,400 \\
SplitWise-Style & 96 & 425 & 26,900 \\
\textbf{ChronosKV} & \textbf{61} & \textbf{224} & \textbf{34,100} \\
\bottomrule
\end{tabular}
\end{table}

\section{Conclusion}
Co-scheduling network KV transfers with accelerator queues eliminates head-of-line blocking in disaggregated LLM serving.

\bibliographystyle{ACM-Reference-Format}
\bibliography{references}
\end{document}
"#;

const SPRINGER_LNCS_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official Springer LNCS Template (llncs.cls + splncs04.bst)
\documentclass[runningheads]{llncs}

\usepackage[T1]{fontenc}
\usepackage{graphicx}
\usepackage{amsmath,amssymb}
\usepackage{booktabs}
\usepackage{hyperref}

\begin{document}

\title{Zero-Knowledge Proof Acceleration via Structured Polynomial Commitments}
\titlerunning{Zero-Knowledge Proof Acceleration}

\author{Alice Zhang\inst{1} \and Bob Chen\inst{1} \and Carol Lin\inst{2}}
\authorrunning{A. Zhang et al.}
\institute{Department of Computer Science, Example University, Cambridge, USA\\
\email{\{alice.zhang,bob.chen\}@example.edu} \and
Institute for Cryptographic Systems, Zurich, Switzerland\\
\email{carol.lin@example.org}}

\maketitle

\begin{abstract}
Succinct non-interactive arguments of knowledge (zk-SNARKs) face steep prover latency when scaling to deep neural verification circuits. We construct a structured multivariate commitment scheme that exploits block-circulant witness symmetry to reduce prover multi-scalar multiplications by $4.2\times$ while maintaining constant proof size.
\keywords{Zero-Knowledge Proofs \and Polynomial Commitments \and Verifiable Computation.}
\end{abstract}

\section{Introduction}
Verifying large-scale deep learning inference~\cite{lecun2015deep,vaswani2017attention} without revealing proprietary model weights motivates efficient cryptographic proof systems.

\section{Structured Commitment Construction}
Given witness vector $\mathbf{w} \in \mathbb{F}_p^N$, our commitment maps structured polynomials via
\begin{equation}\label{eq:lncs-commit}
\mathsf{Com}(\mathbf{w}; r) = g^{r} \prod_{i=1}^{N} g_i^{w_i} \in \mathbb{G}_1.
\end{equation}

\section{Evaluation}
Table~\ref{tab:lncs-bench} compares prover runtime and proof size across circuit sizes.

\begin{table}[h]
\centering
\caption{Prover latency and proof size for $2^{20}$-gate arithmetic circuits.}\label{tab:lncs-bench}
\begin{tabular}{@{}lcc@{}}
\toprule
Proof System & Prover Time (s) $\downarrow$ & Proof Size (Bytes) $\downarrow$ \\
\midrule
Standard KZG & 18.6 & 384 \\
FRI-Based STARK & 12.4 & 48,200 \\
\textbf{Structured-Com (Ours)} & \textbf{4.4} & \textbf{384} \\
\bottomrule
\end{tabular}
\end{table}

\bibliographystyle{splncs04}
\bibliography{references}
\end{document}
"#;

const IEEE_TPAMI_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official IEEE Transactions Template (IEEEtran.cls + IEEEtran.bst)
\documentclass[journal]{IEEEtran}

\usepackage{amsmath,amssymb,amsthm}
\usepackage{booktabs}
\usepackage{graphicx}
\usepackage{xcolor}
\usepackage{cite}
\usepackage[colorlinks=true,linkcolor=blue!65!black,citecolor=blue!65!black,urlcolor=blue!65!black]{hyperref}

\newtheorem{theorem}{Theorem}

\begin{document}

\title{Unified Spectral-Spatial Representation Learning for High-Resolution Visual Understanding}

\author{Alice~Zhang,~\IEEEmembership{Member,~IEEE,}
        Bob~Chen,~\IEEEmembership{Senior~Member,~IEEE,}
        and~Carol~Lin,~\IEEEmembership{Fellow,~IEEE}%
\thanks{A. Zhang and B. Chen are with the Department of Electrical Engineering and Computer Science, Example University, Cambridge, MA 02139 USA (e-mail: alice.zhang@example.edu).}%
\thanks{C. Lin is with the Institute of Visual Intelligence, London, UK.}}

\markboth{IEEE Transactions on Pattern Analysis and Machine Intelligence,~Vol.~XX, No.~X, 2026}%
{Zhang \MakeLowercase{\textit{et al.}}: Unified Spectral-Spatial Representation Learning}

\maketitle

\begin{abstract}
High-resolution visual perception demands models that simultaneously preserve local edge fidelity and capture global semantic context. We propose a dual-branch spectral-spatial architecture that couples multi-scale residual blocks with global Fourier token mixing. Extensive evaluations across image classification, dense detection, and semantic segmentation confirm consistent improvements over both convolutional and self-attention architectures.
\end{abstract}

\begin{IEEEkeywords}
Visual representation learning, Fourier token mixing, dense prediction, high-resolution vision.
\end{IEEEkeywords}

\section{Introduction}
\IEEEPARstart{D}{eep} visual backbones have evolved from hierarchical residual networks~\cite{he2016resnet} to attention-driven Transformers~\cite{vaswani2017attention}. While self-attention excels at global aggregation, its quadratic scaling limits direct application to megapixel imagery.

\section{Spectral-Spatial Mixing Operator}
Given a spatial feature map $\mathbf{F} \in \mathbb{R}^{H \times W \times C}$, our spectral filter modulates frequency components via learnable complex weights $\mathbf{W}_{\mathcal{F}}$:
\begin{equation}\label{eq:tpami-fft}
\mathbf{Y} = \mathcal{F}^{-1}\!\left(\mathbf{W}_{\mathcal{F}} \odot \mathcal{F}(\mathbf{F})\right) + \operatorname{DWConv}_{3\times 3}(\mathbf{F}).
\end{equation}

\begin{theorem}
The operator in~\eqref{eq:tpami-fft} achieves global receptive field in $O(HW \log(HW))$ complexity while remaining strictly equivariant to circular spatial translations.
\end{theorem}

\section{Experimental Validation}
Table~\ref{tab:tpami-results} reports ImageNet-1K top-1 accuracy and COCO detection $\mathrm{AP}^{\mathrm{box}}$.

\begin{table}[!t]
\renewcommand{\arraystretch}{1.15}
\caption{Comparison on ImageNet-1K Classification and COCO Object Detection}
\label{tab:tpami-results}
\centering
\begin{tabular}{@{}lccc@{}}
\toprule
Backbone & Params (M) & Top-1 (\%) & COCO $\mathrm{AP}^{\mathrm{box}}$ \\
\midrule
ResNet-101~\cite{he2016resnet} & 44.5 & 78.3 & 42.0 \\
ViT-Base~\cite{vaswani2017attention} & 86.6 & 81.8 & 46.5 \\
\textbf{SpecMix-B (Ours)} & \textbf{51.2} & \textbf{84.6} & \textbf{50.4} \\
\bottomrule
\end{tabular}
\end{table}

\section{Conclusion}
Integrating global spectral mixing with lightweight spatial convolutions provides an accurate and scalable foundation for dense high-resolution vision tasks.

\bibliographystyle{IEEEtran}
\bibliography{references}
\end{document}
"#;

const ELSEVIER_AI_MAIN_TEX: &str = r#"% !TEX program = pdflatex
% Official Elsevier Journal Template (elsarticle.cls + elsarticle-num.bst)
\documentclass[preprint,12pt]{elsarticle}

\usepackage{amsmath,amssymb,amsthm}
\usepackage{booktabs}
\usepackage{microtype}
\usepackage{xcolor}
\usepackage[colorlinks=true,linkcolor=blue!60!black,citecolor=blue!60!black,urlcolor=blue!60!black]{hyperref}

\newtheorem{theorem}{Theorem}
\journal{Artificial Intelligence}

\begin{document}

\begin{frontmatter}

\title{Formal Verification of Bounded-Rationality Multi-Agent Equilibrium Policies}

\author[inst1]{Alice Zhang\corref{cor1}}
\ead{alice.zhang@example.edu}
\author[inst1]{Bob Chen}
\author[inst2]{Carol Lin}
\cortext[cor1]{Corresponding author.}

\affiliation[inst1]{organization={Department of Computer Science, Example University},
            city={Cambridge},
            country={USA}}
\affiliation[inst2]{organization={Institute for Artificial Intelligence Research},
            city={Zurich},
            country={Switzerland}}

\begin{abstract}
Multi-agent systems operating in safety-critical domains require formal guarantees under bounded computational rationality. We introduce a tractable fixed-point abstraction that certifies $\varepsilon$-quantal response equilibria in continuous-state stochastic games. Our verification algorithm establishes tighter convergence certificates than sampling-based Monte Carlo estimators while scaling linearly with the number of interacting agents.
\end{abstract}

\begin{keyword}
Multi-agent systems \sep Formal verification \sep Quantal response equilibrium \sep Bounded rationality
\end{keyword}

\end{frontmatter}

\section{Introduction}
Autonomous agents trained via deep learning~\cite{lecun2015deep,vaswani2017attention} frequently interact in strategic environments where small specification perturbations can destabilize joint policies.

\section{Equilibrium Certification}
For agent $i \in \{1,\dots,n\}$ with rationality parameter $\beta > 0$, the quantal response policy satisfies
\begin{equation}\label{eq:aij-qre}
\pi_i^*(a_i \mid s) = \frac{\exp\bigl(\beta\, Q_i^{\pi^*}(s, a_i)\bigr)}{\sum_{a'_i \in \mathcal{A}_i} \exp\bigl(\beta\, Q_i^{\pi^*}(s, a'_i)\bigr)}.
\end{equation}

\begin{theorem}
Whenever the interaction Jacobian satisfies $\beta \gamma \|\mathbf{J}\|_\infty < 1$, the Bellman-quantal operator is a strict contraction with a unique certifiable fixed point $\pi^*$.
\end{theorem}

\section{Empirical Verification}
Table~\ref{tab:aij-results} compares certification tightness and runtime across multi-agent game suites.

\begin{table}[h]
\centering
\caption{Equilibrium gap $\varepsilon$ and wall-clock certification time.}
\label{tab:aij-results}
\begin{tabular}{@{}lccc@{}}
\toprule
Verifier & Agents $n$ & Certified Gap $\varepsilon \downarrow$ & Runtime (s) $\downarrow$ \\
\midrule
Monte Carlo Rollout & 16 & 0.142 & 128.5 \\
Interval Bound Prop. & 16 & 0.068 & 19.4 \\
\textbf{Fixed-Point Certifier (Ours)} & \textbf{16} & \textbf{0.011} & \textbf{4.2} \\
\bottomrule
\end{tabular}
\end{table}

\section{Conclusion}
Our contraction-based verification framework bridges game-theoretic equilibrium analysis and scalable neural policy synthesis.

\bibliographystyle{elsarticle-num}
\bibliography{references}
\end{document}
"#;
