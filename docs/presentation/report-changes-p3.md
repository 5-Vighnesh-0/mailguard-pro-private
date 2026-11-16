# Report changes for Overleaf (Presentation 3 feedback)

Each block below is one change. In Overleaf, press Ctrl+F, search for the **Find** text,
and replace it with the **Replace with** text. If a Find text is empty, the new text is
inserted after the line shown in **After**. The simplest alternative is to replace the
whole `main.tex` with the attached file.

## Change 1 (around line 44)

**Find:**
```latex
% TODO: replace the author block with your own details.
% ---------------------------------------------------------------
```
**Replace with:**
```latex
```

## Change 2 (around line 45)

**Find:**
```latex
\IEEEauthorblockN{Vighnesh Nair}
\IEEEauthorblockA{\textit{Department of Computer Science and Engineering}\\
\textit{Your Institution Name}\\
City, Country \\
nairvighnesh50@gmail.com}
```
**Replace with:**
```latex
\IEEEauthorblockN{Kennedy Robinson, Ashrita Koshy, Vighnesh Nair}
\IEEEauthorblockA{\textit{CS/ECE 5584 Network Security, Team 11}\\
\textit{Virginia Tech}\\
Blacksburg, VA, USA}
```

## Change 3 (around line 81)

**Find:**
```latex
record as missing when the lookup merely failed. A full concurrent scan
```
**Replace with:**
```latex
record as missing when the lookup merely failed. Its report-gated rollout plan
answers ``is \code{p=reject} safe?'' correctly in 9 of 10 frozen DMARC-report
scenarios, against 6 for DNS-only advice. A full concurrent scan
```

## Change 4 (around line 123)

**Find:**
```latex
hu2018, foster2015}. A domain publishing \code{v=spf1 include:\_spf.example.com
```
**Replace with:**
```latex
hu2018, foster2015, hu2018secdev}, that the composition of SPF, DKIM and DMARC
across components opens spoofing gaps even where all three are
deployed~\cite{chen2020, shen2021}, and that DKIM deployments routinely carry weak
or stale keys~\cite{wang2022}. A domain publishing \code{v=spf1 include:\_spf.example.com
```

## Change 5 (around line 264)

**Find:**
```latex
hosted service. On the message-content side, Apache
```
**Replace with:**
```latex
hosted service. The closest open-source comparator is
\code{checkdmarc}~\cite{checkdmarc}, a free library and command-line tool that
validates SPF, DMARC and MX records and reports their errors and warnings; it has
no DKIM check, no score and no rollout guidance, and it is the comparator we
evaluate against in Section~\ref{sec:results}. On the message-content side, Apache
```

## Change 6 (around line 279)

**Find:**
```latex
\caption{Solution landscape and differentiation}
```
**Replace with:**
```latex
\caption{Solution landscape and differentiation. Entries for other tools are
from their public documentation~\cite{mxtoolbox, dmarcian, checkdmarc, hardenize};
``partial'' means the capability exists only in a paid tier or only for some
records.}
```

## Change 7 (around line 289)

**Find:**
```latex
\textbf{Capability} & \textbf{MX-} & \textbf{DMARC} & \textbf{Spam-} &
```
**Replace with:**
```latex
\textbf{Capability} & \textbf{MX-} & \textbf{DMARC} & \textbf{check-} &
```

## Change 8 (around line 291)

**Find:**
```latex
 & \textbf{Toolbox} & \textbf{platf.} & \textbf{Assassin} & \textbf{ize} &
```
**Replace with:**
```latex
 & \textbf{Toolbox} & \textbf{platf.} & \textbf{dmarc} & \textbf{ize} &
```

## Change 9 (around line 294)

**Find:**
```latex
Record presence lookup          & \checkmark & \checkmark & --         & \checkmark & \checkmark \\
Recursive SPF lookup count      & partial    & \checkmark & --         & \checkmark & \checkmark \\
Semantic qualifier analysis     & partial    & \checkmark & --         & \checkmark & \checkmark \\
```
**Replace with:**
```latex
Record presence lookup          & \checkmark & \checkmark & \checkmark & \checkmark & \checkmark \\
Recursive SPF lookup count      & partial    & \checkmark & \checkmark & \checkmark & \checkmark \\
Semantic qualifier analysis     & partial    & \checkmark & \checkmark & \checkmark & \checkmark \\
```

## Change 10 (around line 301)

**Find:**
```latex
Works with no \code{rua} data   & \checkmark & --         & n/a        & \checkmark & \checkmark \\
Self-hostable / no vendor data  & --         & --         & \checkmark & --         & \checkmark \\
Message-content triage          & --         & --         & \checkmark & --         & partial \\
Open REST API, no account       & partial    & --         & n/a        & --         & \checkmark \\
```
**Replace with:**
```latex
Rollout gated on report evidence & --        & partial    & --         & --         & \checkmark \\
Failed lookup kept as ``unknown'' & --       & --         & partial    & --         & \checkmark \\
Works with no \code{rua} data   & \checkmark & --         & \checkmark & \checkmark & \checkmark \\
Free, open source, self-hostable & --        & --         & \checkmark & --         & \checkmark \\
Open REST API, no account       & partial    & --         & --         & --         & \checkmark \\
```

## Change 11 (around line 312)

**Find:**
```latex
Three differentiators follow directly from that gap. \emph{(i)~Semantic over
```
**Replace with:**
```latex
Detection alone is not a differentiator: \code{checkdmarc} is free, open
source and, on our holdout, detects more faults than MailGuard Pro
(Section~\ref{sec:results}). What MailGuard Pro adds is a rollout plan that
recommends \code{p=reject} only when DMARC aggregate reports show every
legitimate sender passing, and the treatment of a failed lookup or an unguessable
DKIM selector as ``unknown'' rather than as secure or missing; both are evaluated
below. Three further differentiators follow from the gap. \emph{(i)~Semantic over
```

## Change 12 (around line 491)

**Find:**
```latex
not read as a 0\% component. Such a report receives grade ``?'' (unknown)
instead of a letter: the score covers only the checks that completed, and a
```
**Replace with:**
```latex
not read as a 0\% component. Both parts apply together: the number is still
computed from the checks that completed, \emph{and} the report receives grade
``?'' (unknown) instead of a letter and is marked partial: the score covers only the checks that completed, and a
```

## Change 13 (around line 498)

**Find:**
```latex
penalised.
```
**Replace with:**
```latex
penalised; this is not a failure, so such a report keeps its letter grade. If
SPF, DMARC and MX all go unanswered, the API returns HTTP~503 and no report.
```

## Change 14 (around line 765)

**After:**
```latex

```
**Replace with:**
```latex
\subsection{Testbed E: Rollout Gate}

The rollout plan is the feature we claim as new, so it is evaluated on its own
question: is it safe to move this domain to \code{p=reject}? Ten DMARC
aggregate-report scenarios were written and frozen before the first run, each
with a known answer. A scenario is \emph{safe} when every legitimate sender
passes DMARC, so enforcement would stop only mail the owner does not send; an
empty report is not evidence, so its answer is ``wait''. The scenarios cover
aligned senders, spoofing only, an e-mail service provider (ESP) that is not
aligned, forwarding carried by DKIM, an SPF-only sender, an empty report, a
forgotten internal server with no authentication, a misaligned CRM alongside
spoofing, heavy spoofing that drives the pass rate down, and an ESP aligned on
DKIM only. Three advisors answer every scenario: \emph{DNS-only advice}, which
can only see that the records are valid and so always says ``ready'' (this is
the advice available from a record checker); a \emph{pass-rate rule} of thumb
(ready when at least 95\% of messages pass DMARC); and MailGuard Pro's report
gate. The costly error is ``ready'' when real mail would be rejected.

\subsection{Testbed F: Real Domains}

Testbeds~C and~D are synthetic and author-written. Testbed~F runs both tools on
300 real domains with live DNS. The sample was frozen before the run
(\code{data/realworld-sample.txt}): 150 Tranco top-10k domains that either tool
had flagged for invalid SPF in an earlier 9,981-domain comparison, so that real
faults are well represented, and 150 random others, excluding Testbed~A's 20
domains. Real domains carry no ground truth, so Testbed~F reports agreement
(both, MailGuard only, \code{checkdmarc} only, neither) for invalid SPF and
missing DMARC, with \code{checkdmarc}'s own reason for every SPF disagreement.
Domains where either tool's lookup failed are left out of that fact.

\textbf{Load.} The 20 Testbed~A domains are scanned through the production scan
engine with 1, 5, 10 and 20 scans in flight at once, clearing the cache before
each level, and we report throughput, p50 and p95 latency and the number of
incomplete scans. This measures the engine, not HTTP: the per-IP rate limit
would refuse a single client's burst by design.

```

## Change 15 (around line 803)

**Find:**
```latex
Functional correctness is covered by an offline \code{pytest} suite of 205
```
**Replace with:**
```latex
Functional correctness is covered by an offline \code{pytest} suite of 219
```

## Change 16 (around line 805)

**Find:**
```latex
executed in CI, plus 17 opt-in live-DNS tests. All measurements
```
**Replace with:**
```latex
executed in CI, plus 17 opt-in live-DNS tests. The threat mitigations each have
a test: XML external entities and an entity-expansion bomb in an uploaded
report are rejected; server-side request forgery targets are refused before any
lookup (\code{127.0.0.1}, \code{127.1}, \code{2130706433}, \code{0177.0.0.1},
\code{0x7f000001}, \code{169.254.169.254}, \code{localhost}, \code{[::1]},
\code{::ffff:127.0.0.1}, and a public-looking name that resolves to a private
address); and the 21st scan within a minute from one address receives HTTP~429
while another address is unaffected. All measurements
```

## Change 17 (around line 1169)

**Find:**
```latex
Table~\ref{tab:holdout} reports Testbed~D, run once on the frozen set. On the
```
**Replace with:**
```latex
Table~\ref{tab:holdout} reports Testbed~D, run once on the frozen set. Its
22 cases are 15 that both tools can check, 2 outside \code{checkdmarc}'s scope
and 5 inconclusive. On the
```

## Change 18 (around line 1214)

**After:**
```latex

```
**Replace with:**
```latex
\subsection{Rollout Gate}

Table~\ref{tab:rollout} reports Testbed~E. DNS-only advice is right in 6 of 10
scenarios and says ``ready'' in all four where enforcement would reject a
legitimate sender's mail. The pass-rate rule never says ``ready'' unsafely but
says ``wait'' in both scenarios where heavy spoofing lowers the pass rate even
though every legitimate sender already passes. MailGuard Pro's gate is right in
9 of 10. Its one error is the forgotten internal server: a legitimate source
with no SPF or DKIM at all looks exactly like a spoofer in an aggregate report,
so the gate counts it as what enforcement stops; its summary still asks the
owner to confirm that unauthenticated sources are ones they do not recognise.
The worked example that separates the gate from DNS-only advice is the
misaligned CRM: 60 messages pass SPF for the CRM's own bounce domain but are not
aligned with the owner's, so DNS-only advice would move to \code{p=reject} and
that mail would be rejected, while the gate answers ``not ready'' and names the
source.

\begin{table}[t]
\centering
\caption{Testbed E: ten frozen report scenarios, ``is p=reject safe?''}
\label{tab:rollout}
\footnotesize
\begin{tabular}{@{}lccc@{}}
\toprule
\textbf{Advisor} & \textbf{Correct} & \textbf{Unsafe ``ready''} & \textbf{Needless ``wait''} \\
\midrule
DNS-only advice     & 6/10 & 4 & 0 \\
Pass rate $\ge$ 95\% & 8/10 & 0 & 2 \\
\textbf{MailGuard Pro gate} & \textbf{9/10} & \textbf{1} & \textbf{0} \\
\bottomrule
\end{tabular}
\end{table}

\subsection{Real Domains}

Table~\ref{tab:realworld} reports Testbed~F. On invalid SPF the two tools agree
on 244 of 259 domains. Of the 11 flagged only by \code{checkdmarc}, six are the
holdout weakness appearing in the wild (five \code{include:} targets with no
SPF record, nested below the top level, and one empty \code{ip4:}); one is an
upper-case \code{v=SPF1}, which RFC~7208 treats as case-insensitive, so
\code{checkdmarc} is likely wrong there; one is a lookup count of 11 against our
10; one is an \code{include:} whose DNS server answered SERVFAIL, which
\code{checkdmarc} treats as an error; and in two \code{checkdmarc} found no SPF record. Three of the four flagged
only by MailGuard Pro are \code{include:} targets without SPF that
\code{checkdmarc} did not report. Missing DMARC agrees on 298 of 299.

\begin{table}[t]
\centering
\caption{Testbed F: 300 real domains, live DNS, agreement with checkdmarc}
\label{tab:realworld}
\footnotesize
\begin{tabular}{@{}lcccc@{}}
\toprule
 & \textbf{Both} & \textbf{MG only} & \textbf{cd only} & \textbf{Neither} \\
\midrule
Invalid SPF (259)   & 86 & 4 & 11 & 158 \\
Missing DMARC (299) & 71 & 0 & 1  & 227 \\
\bottomrule
\end{tabular}
\end{table}

\subsection{Load}

With 1, 5, 10 and 20 scans in flight the engine completed 1.1, 7.8, 9.2 and
14.4 scans per second, with p95 latencies of 2.6, 1.7, 0.9 and 1.2~s and no
incomplete scan at any level. The operating system's own resolver cache warms
across levels, so the higher levels are somewhat optimistic; even so, a burst
of 20 concurrent scans stays an order of magnitude inside the 20-second
deadline.

```

## Change 19 (around line 1303)

**Find:**
```latex
real-world input to trigger. The current offline suite (205 tests)
```
**Replace with:**
```latex
real-world input to trigger. The current offline suite (219 tests)
```

## Change 20 (around line 1411)

**Find:**
```latex
short of the 90\% target. For the security analyst, the operative output is the per-domain
```
**Replace with:**
```latex
short of the 90\% target, so the comparative goal of detecting at least as many
faults as \code{checkdmarc} is also not met on the holdout. The reliability goal
of never giving a confident result after a failed lookup is met: none of the
five inconclusive holdout cases was reported as missing or secure. The rollout
gate is right in 9 of 10 report scenarios against 6 for DNS-only advice, with
one unsafe ``ready''. For the security analyst, the operative output is the per-domain
```

## Change 21 (around line 1437)

**Find:**
```latex
accuracy claim needs a new one. The message
```
**Replace with:**
```latex
accuracy claim needs a new one. Testbed~F uses real domains but measures
agreement with \code{checkdmarc}, not accuracy, and Testbed~E's scenarios were
also written by the authors. Ten clean controls with no false positive still
allow a true false-positive rate of up to about 31\% (two-sided 95\% bound).
Several parts of the system are not evaluated at all: the monitoring and
blocklist modules, the message check on modern mail, and the 0--100 score
itself, which orders fixes but is not validated against any reference. The
rollout gate cannot distinguish a legitimate sender with no authentication from
a spoofer. A planned comparison of analyst time (manual inspection against
MailGuard Pro) was not carried out. The message
```

## Change 22 (around line 1494)

**Find:**
```latex
# tests (205 offline; -m network for live DNS)
```
**Replace with:**
```latex
# tests (219 offline; -m network for live DNS)
```

## Change 23 (around line 1508)

**After:**
```latex
python eval_holdout.py   # -> eval_holdout.json
```
**Replace with:**
```latex
# Testbed E: rollout gate scenarios (offline)
python eval_rollout.py   # -> eval_rollout.json
# Testbed F: 300 real domains vs checkdmarc (needs DNS)
python eval_realworld.py # -> eval_realworld.json
# Load: 1/5/10/20 scans in flight (needs DNS)
python eval_load.py      # -> eval_load.json
```

## Change 24 (around line 1521)

**Find:**
```latex
Testbeds~B, C and~D are fully deterministic and offline; \code{eval.py} scores only the
```
**Replace with:**
```latex
Testbeds~B--E are fully deterministic and offline; \code{eval.py} scores only the
```

## Change 25 (around line 1547)

**Find:**
```latex
errors inside nested SPF records that \code{checkdmarc} catches.
```
**Replace with:**
```latex
errors inside nested SPF records that \code{checkdmarc} catches, a weakness that
also appears on 300 real domains, where the two tools otherwise agree on 244 of
259 SPF verdicts. Its contribution is therefore not detection but the report
gate on enforcement, which answered ``is \code{p=reject} safe?'' correctly in 9
of 10 scenarios against 6 for DNS-only advice, and the refusal to treat a lookup
that failed as a result.
```

## Change 26 (around line 1609)

**After:**
```latex

```
**Replace with:**
```latex
\bibitem{hu2018secdev}
H. Hu, P. Peng, and G. Wang, ``Towards Understanding the Adoption of
Anti-Spoofing Protocols in Email Systems,'' in \emph{Proc. IEEE Cybersecurity
Development (SecDev)}, 2018.

\bibitem{chen2020}
J. Chen, V. Paxson, and J. Jiang, ``Composition Kills: A Case Study of Email
Sender Authentication,'' in \emph{Proc. 29th USENIX Security Symposium}, 2020.

\bibitem{shen2021}
K. Shen \emph{et al.}, ``Weak Links in Authentication Chains: A Large-scale
Analysis of Email Sender Spoofing Attacks,'' in \emph{Proc. 30th USENIX Security
Symposium}, 2021.

\bibitem{wang2022}
C. Wang \emph{et al.}, ``A Large-scale and Longitudinal Measurement Study of DKIM
Deployment,'' in \emph{Proc. 31st USENIX Security Symposium}, 2022.

\bibitem{checkdmarc}
S. Whalen, ``checkdmarc: A Python module and command line utility for validating
SPF and DMARC DNS records,'' version 6.0.3. [Online]. Available:
\url{https://github.com/domainaware/checkdmarc}

```

