"""Generate the dark, animated architecture diagrams in assets/arch/ (python3 tools/arch_diagrams.py).

Each diagram mirrors the components in the project's own README diagram; nothing is added that the code
doesn't have. Pure SVG + CSS so it works inside <img>, scales crisply, and weighs a few KB.
"""
from __future__ import annotations

import math
from pathlib import Path
from xml.sax.saxutils import escape as esc

OUT = Path(__file__).resolve().parent.parent / "assets" / "arch"

C = {  # kind -> rgb
    "user": (148, 163, 184), "git": (251, 146, 60), "k8s": (56, 189, 248), "ai": (167, 139, 250),
    "data": (96, 165, 250), "ops": (45, 212, 191), "gate": (52, 211, 153), "sec": (248, 113, 113),
    "aws": (251, 191, 36), "net": (129, 140, 248), "warn": (251, 146, 60),
}
FONT = "Inter, 'Segoe UI', system-ui, -apple-system, Helvetica, Arial, sans-serif"
MONO = "'JetBrains Mono', 'SF Mono', ui-monospace, Menlo, Consolas, monospace"


def rgb(k, a=1.0):
    r, g, b = C[k]
    return f"rgba({r},{g},{b},{a})"


class D:
    def __init__(self, name, w, h, caption, nw=176, nh=58):
        self.name, self.w, self.h, self.caption, self.nw, self.nh = name, w, h, caption, nw, nh
        self.zones, self.nodes, self.edges = [], {}, []

    def zone(self, x, y, w, h, title, kind="k8s", dashed=False):
        self.zones.append((x, y, w, h, title, kind, dashed))

    def node(self, id, x, y, label, sub="", kind="k8s", ic="", w=None):
        self.nodes[id] = dict(x=x, y=y, label=label, sub=sub, kind=kind, ic=ic, w=w or self.nw)

    def edge(self, a, b, label="", kind="flow", bend=0.0, dashed=False):
        self.edges.append((a, b, label, kind, bend, dashed))

    # geometry ---------------------------------------------------------------------------------
    def _clip(self, n, tx, ty):
        dx, dy = tx - n["x"], ty - n["y"]
        if dx == 0 and dy == 0:
            return n["x"], n["y"]
        hw, hh = n["w"] / 2 + 3, self.nh / 2 + 3
        t = min(hw / abs(dx) if dx else 1e9, hh / abs(dy) if dy else 1e9)
        return n["x"] + dx * t, n["y"] + dy * t

    def render(self) -> str:
        o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" role="img" '
             f'aria-label="{esc(self.caption)}">']
        o.append(f"""<defs>
<radialGradient id="g1" cx=".15" cy=".1" r=".7"><stop offset="0" stop-color="#1E3A8A" stop-opacity=".45"/><stop offset="1" stop-color="#1E3A8A" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx=".9" cy=".95" r=".6"><stop offset="0" stop-color="#6D28D9" stop-opacity=".35"/><stop offset="1" stop-color="#6D28D9" stop-opacity="0"/></radialGradient>
<pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="#1B2540" stroke-width=".6"/></pattern>
<filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#111A33"/><stop offset="1" stop-color="#0A1124"/></linearGradient>
""")
        for k in ("flow", "gate", "warn", "muted"):
            col = {"flow": "#38BDF8", "gate": "#34D399", "warn": "#FB923C", "muted": "#64748B"}[k]
            o.append(f'<marker id="m-{k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" '
                     f'orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{col}"/></marker>')
        o.append("</defs>")
        o.append(f"""<style>
.t{{font-family:{FONT};}} .m{{font-family:{MONO};}}
.base{{fill:none;stroke:#2A3756;stroke-width:1.6}}
.fl{{fill:none;stroke-width:2;stroke-linecap:round;stroke-dasharray:3 15;animation:f 1.4s linear infinite}}
.fl.d{{animation-duration:2.4s}}
@keyframes f{{to{{stroke-dashoffset:-18}}}}
.pulse{{animation:p 3.2s ease-in-out infinite}} @keyframes p{{50%{{opacity:.35}}}}
@media (prefers-reduced-motion: reduce){{.fl,.pulse{{animation:none}}}}
</style>""")
        o.append(f'<rect width="{self.w}" height="{self.h}" fill="#060A17"/>'
                 f'<rect width="{self.w}" height="{self.h}" fill="url(#grid)" opacity=".55"/>'
                 f'<rect width="{self.w}" height="{self.h}" fill="url(#g1)"/><rect width="{self.w}" height="{self.h}" fill="url(#g2)"/>')
        o.append(f'<text class="m" x="26" y="{self.h - 18}" font-size="11" fill="#4B5B7C" letter-spacing="1.5">'
                 f'{esc(self.caption.upper())}</text>')
        o.append(f'<text class="m" x="{self.w - 26}" y="{self.h - 18}" font-size="11" fill="#4B5B7C" '
                 f'letter-spacing="1.5" text-anchor="end">HUMANLAYER AI</text>')
        for x, y, w, h, title, kind, dashed in self.zones:
            da = ' stroke-dasharray="6 6"' if dashed else ""
            o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="{rgb(kind, .035)}" '
                     f'stroke="{rgb(kind, .38)}" stroke-width="1.2"{da}/>')
            o.append(f'<rect x="{x + 16}" y="{y - 9}" width="{len(title) * 7.4 + 18}" height="18" rx="9" fill="#060A17" '
                     f'stroke="{rgb(kind, .45)}"/>')
            o.append(f'<text class="m" x="{x + 25}" y="{y + 4}" font-size="10.5" font-weight="600" letter-spacing=".8" '
                     f'fill="{rgb(kind, .95)}">{esc(title.upper())}</text>')
        labels = []
        for a, b, label, kind, bend, dashed in self.edges:
            A, B = self.nodes[a], self.nodes[b]
            mx, my = (A["x"] + B["x"]) / 2, (A["y"] + B["y"]) / 2
            dx, dy = B["x"] - A["x"], B["y"] - A["y"]
            L = math.hypot(dx, dy) or 1
            cx, cy = mx - dy / L * bend, my + dx / L * bend
            x1, y1 = self._clip(A, cx, cy)
            x2, y2 = self._clip(B, cx, cy)
            d = f"M{x1:.1f} {y1:.1f} Q{cx:.1f} {cy:.1f} {x2:.1f} {y2:.1f}"
            col = {"flow": "#38BDF8", "gate": "#34D399", "warn": "#FB923C", "muted": "#64748B"}[kind]
            base_da = ' stroke-dasharray="5 6"' if dashed else ""
            o.append(f'<path class="base" d="{d}"{base_da} marker-end="url(#m-{kind})"/>')
            o.append(f'<path class="fl{" d" if dashed else ""}" d="{d}" stroke="{col}"/>')
            if label:
                lx, ly = .25 * x1 + .5 * cx + .25 * x2, .25 * y1 + .5 * cy + .25 * y2
                labels.append((lx, ly, label, col))
        for n in self.nodes.values():
            x, y, w, h, k = n["x"] - n["w"] / 2, n["y"] - self.nh / 2, n["w"], self.nh, n["kind"]
            o.append(f'<rect class="pulse" x="{x - 4}" y="{y - 4}" width="{w + 8}" height="{h + 8}" rx="16" fill="none" '
                     f'stroke="{rgb(k, .22)}" stroke-width="6" filter="url(#glow)"/>')
            o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="13" fill="url(#card)" stroke="{rgb(k, .6)}" '
                     f'stroke-width="1.3"/>')
            o.append(f'<rect x="{x + 1}" y="{y + 1}" width="{w - 2}" height="1.4" rx=".7" fill="{rgb(k, .5)}"/>')
            ic = n["ic"] or n["label"][:2]
            o.append(f'<rect x="{x + 10}" y="{y + h / 2 - 17}" width="34" height="34" rx="10" fill="{rgb(k, .14)}" '
                     f'stroke="{rgb(k, .55)}"/>')
            fs = 15 if len(ic) <= 1 else 12 if len(ic) == 2 else 10
            o.append(f'<text class="m" x="{x + 27}" y="{y + h / 2 + fs * .36:.1f}" font-size="{fs}" font-weight="700" '
                     f'text-anchor="middle" fill="{rgb(k)}">{esc(ic)}</text>')
            ty = y + h / 2 + (-3 if n["sub"] else 5)
            o.append(f'<text class="t" x="{x + 54}" y="{ty}" font-size="13.5" font-weight="650" fill="#F1F5F9">'
                     f'{esc(n["label"])}</text>')
            if n["sub"]:
                o.append(f'<text class="m" x="{x + 54}" y="{ty + 16}" font-size="10" fill="#8494AB">{esc(n["sub"])}</text>')
        for lx, ly, label, col in labels:
            wdt = len(label) * 6.3 + 14
            o.append(f'<rect x="{lx - wdt / 2:.1f}" y="{ly - 10:.1f}" width="{wdt:.1f}" height="19" rx="9.5" fill="#0A1124" '
                     f'stroke="{col}" stroke-opacity=".45"/>')
            o.append(f'<text class="m" x="{lx:.1f}" y="{ly + 3.6:.1f}" font-size="10" text-anchor="middle" fill="{col}">'
                     f'{esc(label)}</text>')
        o.append("</svg>")
        return "\n".join(o)


class D2(D):
    """D plus numbered flow-step badges at fixed points (cloudmart)."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.badges = []

    def badge(self, x, y, n, kind="warn"):
        self.badges.append((x, y, n, kind))

    def render(self):
        svg = super().render()
        extra = []
        for x, y, n, kind in self.badges:
            extra.append(
                f'<circle cx="{x}" cy="{y}" r="12" fill="#060A17" stroke="{rgb(kind)}" stroke-width="1.6"/>'
                f'<circle cx="{x}" cy="{y}" r="15" fill="none" stroke="{rgb(kind, .25)}" stroke-width="3"/>'
                f'<text class="m" x="{x}" y="{y + 4.2}" font-size="12" font-weight="700" text-anchor="middle" '
                f'fill="{rgb(kind)}">{n}</text>'
            )
        return svg.replace("</svg>", "\n".join(extra) + "\n</svg>")


class B(D):
    """D plus numbered step badges that match a README walkthrough."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.steps = []

    def step(self, n, node_id):
        self.steps.append((n, node_id))

    def render(self):
        svg = super().render().replace('font-size="13.5"', 'font-size="14.5"')
        badges = []
        for n, nid in self.steps:
            node = self.nodes[nid]
            cx, cy = node["x"] - node["w"] / 2 + 2, node["y"] - self.nh / 2 + 2
            badges.append(
                f'<circle cx="{cx}" cy="{cy}" r="13" fill="#FBBF24" stroke="#060A17" stroke-width="3"/>'
                f'<text class="m" x="{cx}" y="{cy + 4.5}" font-size="13" font-weight="800" text-anchor="middle" '
                f'fill="#060A17">{esc(str(n))}</text>')
        return svg.replace("</svg>", "\n".join(badges) + "\n</svg>")


def llm_pilot():
    d = D("llm-pilot", 1200, 672, "llm-pilot-to-production · private GKE, London")
    d.zone(150, 120, 760, 505, "Private GKE · europe-west2 (London)", "k8s")
    d.zone(210, 215, 620, 110, "Argo Rollouts canary", "warn", dashed=True)
    d.node("git", 530, 52, "Git", "GitOps repo", "git", "⎇")
    d.node("argo", 530, 165, "Argo CD", "app-of-apps", "k8s", "AR")
    d.node("canary", 360, 270, "assistant-api", "canary", "warn", "C")
    d.node("stable", 680, 270, "assistant-api", "stable", "k8s", "S")
    d.node("user", 1060, 270, "Staff user", "browser", "user", "U", w=180)
    d.node("vllm", 360, 390, "vLLM model server", "Qwen2.5 · CPU → GPU", "ai", "AI", w=200)
    d.node("mlflow", 690, 390, "MLflow 3", "traces · registry · evals", "ai", "ML", w=222)
    d.node("prom", 360, 480, "Prometheus + Grafana", "metrics · alerts", "ops", "PG", w=200)
    d.node("pg", 680, 480, "CloudNativePG", "Postgres", "data", "DB")
    d.node("gate", 360, 575, "Release gate", "eval suite + error rate", "gate", "✓", w=200)
    d.node("gcs", 1060, 480, "GCS artifacts", "Workload Identity", "data", "GC", w=180)
    d.edge("git", "argo", "sync")
    d.edge("argo", "canary"); d.edge("argo", "stable")
    d.edge("user", "stable", "RAG + PII redaction")
    d.edge("canary", "vllm"); d.edge("stable", "vllm")
    d.edge("stable", "mlflow", "traces", dashed=True)
    d.edge("vllm", "prom", "metrics", dashed=True)
    d.edge("prom", "gate", "", "gate", dashed=True)
    d.edge("gate", "canary", "promote / roll back", "warn", bend=-150)
    d.edge("mlflow", "pg"); d.edge("mlflow", "gcs")
    return d


def jenkins():
    d = D("jenkins", 1200, 672, "jenkins-enterprise-platform · golden AMI + disposable controller")
    d.zone(26, 40, 600, 140, "1 · Golden AMI pipeline", "aws")
    d.zone(214, 214, 600, 120, "2 · Infrastructure pipeline", "net")
    d.zone(214, 368, 960, 120, "3 · Runtime · VPC us-east-1", "k8s")
    d.zone(26, 522, 1150, 112, "4 · Operate and secure", "sec")
    d.node("packer", 126, 112, "Packer build", "Ubuntu + Jenkins", "aws", "PK")
    d.node("scan", 326, 112, "Trivy + Inspector", "image scan", "sec", "SC")
    d.node("ami", 526, 112, "Versioned AMI", "DR copy", "aws", "AMI")
    d.node("sec", 330, 276, "tfsec · Checkov", "Gitleaks", "sec", "TF")
    d.node("tf", 600, 276, "Terraform", "plan → approval → apply", "gate", "✓", w=200)
    d.node("eng", 330, 430, "Engineers", "", "user", "U")
    d.node("alb", 560, 430, "ALB", "TLS", "net", "LB")
    d.node("ctrl", 800, 430, "Jenkins controller", "ASG · disposable", "k8s", "J", w=190)
    d.node("efs", 1050, 430, "EFS", "JENKINS_HOME", "data", "FS")
    xs = [120, 310, 500, 690, 880, 1070]
    for i, (lab, sub, ic) in enumerate([("CloudWatch", "dashboards + alarms", "CW"), ("Backups", "S3 · KMS", "S3"),
                                        ("GuardDuty", "threat detection", "GD"), ("Security Hub", "findings", "SH"),
                                        ("AWS Config", "drift rules", "CF"), ("CloudTrail", "audit log", "CT")]):
        d.node(f"o{i}", xs[i], 586, lab, sub, "sec" if i >= 2 else "ops", ic, w=172)
    d.edge("packer", "scan"); d.edge("scan", "ami")
    d.edge("ami", "tf", "AMI ID")
    d.edge("sec", "tf")
    d.edge("tf", "ctrl", "", "gate", dashed=True)
    d.edge("eng", "alb"); d.edge("alb", "ctrl"); d.edge("ctrl", "efs", "NFS")
    d.edge("ctrl", "o0", "", "muted"); d.edge("ctrl", "o1", "", "muted")
    return d


def robot_shop():
    d = D("robot-shop", 1200, 672, "robot-shop-azure-platform · GitOps + DevSecOps on AKS")
    d.zone(430, 40, 745, 290, "AKS cluster", "k8s")
    d.zone(26, 470, 390, 150, "CI · GitHub Actions", "net")
    d.node("cert", 560, 115, "cert-manager", "Let's Encrypt", "gate", "CM")
    d.node("nginx", 800, 115, "NGINX ingress", "+ NetworkPolicies", "net", "NX")
    d.node("graf", 1050, 115, "Grafana", "dashboards", "ops", "GF")
    d.node("argo", 560, 255, "Argo CD", "auto dev · manual prod", "k8s", "AR", w=190)
    d.node("shop", 800, 255, "robot-shop", "12 services", "k8s", "RS")
    d.node("prom", 1050, 255, "SLO alerts", "Prometheus", "ops", "PR")
    d.node("dev", 120, 400, "Developer push", "", "user", "U")
    d.node("detect", 120, 548, "Changed services", "matrix build", "net", "GA", w=176)
    d.node("scan", 318, 548, "Security gate", "Trivy: CRITICAL fails", "sec", "✓", w=186)
    d.node("helm", 560, 420, "helm-charts", "values-dev.yaml", "git", "⎇")
    d.node("kv", 800, 420, "Key Vault", "Secrets Store CSI", "sec", "KV")
    d.node("tf", 560, 580, "Terraform", "bootstrap · shared · envs", "net", "TF", w=196)
    d.node("acr", 800, 580, "ACR", "v<date>-<sha>", "data", "CR")
    d.edge("dev", "detect"); d.edge("detect", "scan")
    d.edge("scan", "helm", "commit tag"); d.edge("scan", "acr", "push image", bend=-75)
    d.edge("helm", "argo", "sync"); d.edge("argo", "shop")
    d.edge("cert", "nginx"); d.edge("nginx", "shop")
    d.edge("kv", "shop", "mount secrets"); d.edge("acr", "shop", "pull", bend=120)
    d.edge("tf", "kv", "", "muted", dashed=True); d.edge("tf", "acr", "", "muted", dashed=True)
    d.edge("shop", "prom", "scrape"); d.edge("prom", "graf")
    return d


def cloudmart():
    d = D2("cloudmart", 1200, 672, "cloudmart-enterprise-iam-automation · agentic least-privilege IAM", nw=176, nh=50)
    # request -> agent -> MCP tools -> AWS
    d.zone(20, 140, 180, 205, "People", "user")
    d.zone(220, 40, 250, 78, "Amazon Bedrock", "ai")
    d.zone(220, 140, 250, 205, "Agent loop", "k8s")
    d.zone(490, 40, 240, 305, "MCP tool server", "net")
    d.zone(750, 40, 430, 305, "AWS APIs", "aws")
    # lanes
    d.zone(20, 374, 1160, 96, "Security controls · see threat model", "sec")
    d.zone(20, 500, 780, 112, "Observability and evidence", "ops")
    d.zone(820, 500, 360, 112, "Next · designed, not built", "user", dashed=True)

    d.node("req", 110, 195, "Requester", "iam-agent run", "user", "U", w=164)
    d.node("appr", 110, 300, "Approver", "named human", "user", "✓", w=164)
    d.node("bedrock", 345, 79, "Bedrock", "Converse · ApplyGuardrail", "ai", "AI", w=220)
    d.node("agent", 345, 195, "Agent", "tool use · stop rules", "k8s", "AG", w=220)
    d.node("store", 345, 300, "Change request", "sha256-bound · 1 use", "gate", "CR", w=220)
    d.node("t1", 610, 85, "analyse · draft", "fixed action catalogue", "net", "T1", w=210)
    d.node("t2", 610, 180, "validate · simulate", "deterministic + AWS", "net", "T2", w=210)
    d.node("t3", 610, 268, "open_change_request", "applies nothing", "net", "T3", w=210)
    d.node("aa", 875, 85, "Access Analyzer", "ValidatePolicy · NoNewAccess", "aws", "AA", w=230)
    d.node("sim", 875, 180, "IAM simulation", "SimulateCustomPolicy", "aws", "SM", w=230)
    d.node("iam", 875, 300, "IAM", "CreateRole · apply role", "aws", "IAM", w=230)
    d.node("bnd", 1085, 180, "Boundary", "permission ceiling", "sec", "PB", w=170)
    d.node("role", 1085, 300, "New role", "/agent-managed/", "gate", "R", w=170)

    sec = [("Injection checks", "request + tools", "sec", "IN"),
           ("Guardrails", "Bedrock · in + out", "sec", "GR"),
           ("Step allow-list", "JSON Schema args", "sec", "AL"),
           ("Run budget", "turns, tokens, $", "warn", "$"),
           ("Approval gate", "hash · 1 use", "warn", "✓"),
           ("Split IAM roles", "read-only vs apply", "sec", "RO")]
    for i, (lab, sub, kind, ic) in enumerate(sec):
        d.node(f"s{i}", 112 + i * 194, 425, lab, sub, kind, ic, w=172)
    obs = [("OTel GenAI spans", "chat · execute_tool", "OT"), ("JSON audit log", "every decision", "LG"),
           ("Evaluation", "22 cases · 90% gate", "EV"), ("Adversarial suite", "15 attacks blocked", "AD")]
    for i, (lab, sub, ic) in enumerate(obs):
        d.node(f"o{i}", 117 + i * 189, 558, lab, sub, "ops", ic, w=178)
    d.node("n0", 910, 558, "Approval UI", "Slack or web", "user", "UI", w=168)
    d.node("n1", 1092, 558, "Live-model eval", "sandbox, scheduled", "user", "LM", w=168)

    d.edge("req", "agent")
    d.edge("agent", "bedrock", "", "flow")
    d.edge("agent", "t1")
    d.edge("agent", "t2")
    d.edge("agent", "t3")
    d.edge("t2", "aa")
    d.edge("t2", "sim", "", "muted", dashed=True)
    d.edge("aa", "bnd", "ceiling", "muted", dashed=True)
    d.edge("t3", "store", "", "gate")
    d.edge("appr", "store", "", "gate")
    d.edge("store", "iam", "token + same hash", "warn", bend=62)
    d.edge("iam", "role")
    d.edge("bnd", "role", "caps", "gate")

    steps = [(212, 180, 1), (370, 137, 2), (468, 128, 3), (735, 120, 4), (480, 262, 5), (212, 288, 6), (690, 342, 7)]
    for x, y, n in steps:
        d.badge(x, y, n)
    return d


def healthhub():
    d = B("healthhub", 1600, 836,
          "healthhub-enterprise-platform · agentic patient communications · rebuild of client work",
          nw=210, nh=58)
    # Zones
    d.zone(430, 45, 1160, 100, "AWS AI services", "ai")
    d.zone(195, 185, 210, 365, "Edge and auth (existing)", "net")
    d.zone(430, 185, 530, 365, "Step Functions · patient-comms workflow", "k8s")
    d.zone(1235, 185, 355, 230, "MCP tools", "ops")
    d.zone(1235, 445, 355, 105, "Next · not built yet", "user", dashed=True)
    d.zone(30, 585, 1560, 72, "Security controls · each covered by tests", "sec")
    d.zone(30, 692, 1560, 72, "Observability and evaluation", "ops")

    # AWS AI services (top row, each directly above the step or tool that calls it)
    d.node("cm", 560, 95, "Comprehend Medical", "DetectPHI", "ai", "CM", w=220)
    d.node("bedrock", 830, 95, "Bedrock model", "Converse + tool use", "ai", "AI", w=220)
    d.node("guard", 1100, 95, "Bedrock Guardrails", "in-loop + ApplyGuardrail", "ai", "GR", w=230)
    d.node("translate_svc", 1340, 95, "Translate", "Amazon Translate", "aws", "TR", w=160)
    d.node("transcribe_svc", 1503, 95, "Transcribe", "Amazon Transcribe", "aws", "TS", w=160)

    # Clients and existing edge
    d.node("patient", 100, 250, "Patient", "message, audio", "user", "U", w=170)
    d.node("reviewer", 100, 370, "Reviewer", "named clinic staff", "user", "R", w=170)
    d.node("cf", 300, 250, "CloudFront · WAF", "", "net", "CF", w=190)
    d.node("cognito", 300, 370, "Cognito", "JWT · reviewers group", "sec", "ID", w=190)
    d.node("api", 300, 490, "API Gateway", "existing services", "net", "AG", w=190)

    # Workflow
    d.node("redact", 560, 250, "Redact PHI", "before any model call", "k8s", "λ")
    d.node("draft", 830, 250, "Draft agent", "budgeted tool loop", "ai", "λ")
    d.node("gcheck", 830, 370, "Guardrail check", "final draft", "gate", "λ")
    d.node("review", 560, 370, "Human review", "task token · single use", "warn", "✓")
    d.node("send", 830, 490, "Send", "SNS · approved hash only", "gate", "λ")

    # Tools
    d.node("translate", 1340, 250, "translate", "draft step", "ops", "T", w=160)
    d.node("transcribe", 1503, 250, "transcribe", "Redact step only", "ops", "T", w=160)
    d.node("extract", 1340, 360, "extract", "draft step", "ops", "T", w=160)
    d.node("summarise", 1503, 360, "summarise", "draft step", "ops", "T", w=160)

    # Next
    d.node("ui", 1340, 497, "Reviewer UI", "API route", "user", "…", w=160)
    d.node("trigger", 1503, 497, "Trigger", "StartExecution", "user", "…", w=160)

    # Security lane
    for i, (lab, sub, ic) in enumerate([
        ("PHI redaction", "Comprehend Medical + regex", "R"),
        ("Injection defences", "data, never instructions", "!"),
        ("Tool allow-list", "per step · schema-checked", "A"),
        ("Run budget", "iterations · tokens · cost", "$"),
        ("Output guard", "no PHI, links or advice", "O"),
        ("Least privilege", "role per Lambda · KMS", "IAM"),
    ]):
        d.node(f"s{i}", 165 + i * 255, 621, lab, sub, "sec", ic, w=240)

    # Observability lane
    for i, (lab, sub, ic) in enumerate([
        ("OpenTelemetry", "GenAI spans: chat · execute_tool", "OT"),
        ("JSON logs", "counts and hashes, no message text", "{}"),
        ("CloudWatch · X-Ray", "configured in Terraform", "CW"),
        ("Eval + adversarial", "15 cases · 15 attacks, pytest", "EV"),
    ]):
        d.node(f"o{i}", 225 + i * 383, 728, lab, sub, "ops", ic, w=330)

    # Edges
    d.edge("patient", "cf")
    d.edge("cognito", "api", "JWT", "muted")
    d.edge("reviewer", "cognito")
    d.edge("cognito", "review", "decision", "warn", dashed=True)
    d.edge("redact", "cm")
    d.edge("redact", "draft")
    d.edge("draft", "bedrock")
    d.edge("draft", "translate", "tool use")
    d.edge("draft", "extract", "", "flow")
    d.edge("draft", "gcheck")
    d.edge("gcheck", "guard", "", bend=-40)
    d.edge("gcheck", "review", "", "gate")
    d.edge("review", "send", "approved", "gate")
    d.edge("translate", "translate_svc")
    d.edge("transcribe", "transcribe_svc")

    for n, nid in enumerate(["redact", "draft", "gcheck", "review", "send"], 1):
        d.step(n, nid)
    return d


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for f in (llm_pilot, jenkins, robot_shop, cloudmart, healthhub):
        d = f()
        (OUT / f"{d.name}.svg").write_text(d.render())
        print("wrote", d.name)
