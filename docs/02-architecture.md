# 2. Architecture

*Revision 11 (2026-12-30): clean architecture — **the folders are the layers**: `domain`, `contracts`, `application` (with its ports), `infrastructure`, and the programs that put them together (§2.2, §2.13, §2.15); every way out of the rules is a port. ExamMode asks Windows who answers on the Guard's port before it says anything, and a journal folder that isn't the system's isn't believed (§2.4); a lab computer tells what it has installed once a student has joined on it, with the student's token (§2.7, §2.10); the exported log is the whole log.*

*Revision 10 (2026-11-14): M4, from what real Windows showed — **the exam bar holds the top of the screen through the work area**, as an AppBar needs Explorer and Explorer is stopped (D6, §2.4); **ExamMode talks to the Guard on 127.0.0.1:47802**, not a named pipe, and only who locked can unlock (§2.4); the firewall is switched on before outbound is blocked, read through PowerShell and changed through `netsh` (§2.4, §2.6); the process guard looks every half second and needs no window-event hook (§2.5); the keyboard hook is given its rules as data (§2.5); ExamMode remembers its exam in `exam.json` for `--resume` (§2.4). Details in [`acceptance/M4.md`](acceptance/M4.md) §3.*

*Revision 9 (2026-11-14): M6 — `refused { left }` says when and how the student left, for screen 10; `joined` lists the files to give, which a lab computer fetches from `GET /runs/<run>/files/<name>` with its token (§2.7, §2.9); an exam's files are kept beside the database in `exam-files/<exam>/` (§2.11); class lists are read by `src/domain/exam/roster.ts` and the log is written by `src/domain/exam/log.ts`.*

*Revision 8 (2026-11-14): M3 — the state behind the screens lives in the main process without Electron (`teacher/desk.ts`, `student/flow.ts`), and the windows are thin glue in `src/main/shell` (§2.13); `joined` tells a lab computer about the exam, and the beacon carries its length (§2.7); the exam browser's pages are views under ExamMode's own strip, and a blocked page is ExamMode's screen, not a web page (§2.6); `--teacher` until the licence (§2.14).*

*Revision 7 (2026-11-14): M2 — SQLite is Node's own (`node:sqlite`), so nothing is compiled for Electron (§2.11); the server's addresses, the wrong-code limit, and *Let back in* reaching a waiting ExamMode as `joined` (§2.7); a run keeps the time added for everyone, not its end; an attempt also keeps its token (§2.11); backups that aren't in the hand-in are kept apart (§2.9). The cases the documents didn't cover are in [`acceptance/M2.md`](acceptance/M2.md) §3.*

*Revision 6 (2026-11-11): M1 — `decide()` also takes the account's environment and ExamMode's own paths, and knows a browser by its product name as well as its file name (§2.5); the journal is written one entry a line, so a half-written entry can be told apart (§2.4); the cases §2.8's table didn't cover are in [`acceptance/M1.md`](acceptance/M1.md) §2, for the teacher's yes or no.*

*Revision 5 (2026-11-10): CI on GitHub — `check` on macOS and `check:win` on `windows-latest` for every push; `check:quick` stays a local pre-commit hook (§2.14).*

*Revision 3 (2026-11-10): a review before M0. The Guard is its **own program** and ExamMode's Electron fuses are set, so ExamMode.exe can't be used to run other code through the firewall (D3, D10); after stopping suddenly the Guard **starts ExamMode again** to show 10 (§2.4); a **`resume`** message after a network gap, and a token on the Guard's `stopped` (§2.7); **before Start** a stop isn't leaving (§2.8); ExamMode only reaches the teacher, plus 80/443 when the exam has websites (§2.6); the Exam folder is deleted only after the teacher has confirmed the files (§2.9); extra time per student (§2.11); the teacher's side on Windows or macOS.*

*Revision 2 (2026-11-10): the exam browser is optional — it exists only when the exam has websites (Q14); classes carry school emails (Q12).*

*Revision 1 (2026-11-10): first design, for the teacher's comments. Requirement IDs (F-12, N-04, R1, Q5…) refer to [`01-analysis-and-requirements.md`](01-analysis-and-requirements.md); screen numbers refer to the [prototype](../design/screens/index.html).*

---

## Contents

1. [2.1 Decisions](#21-decisions)
2. [2.2 Processes and layers](#22-processes-and-layers)
3. [2.3 An exam from start to end](#23-an-exam-from-start-to-end)
4. [2.4 Locking a lab computer](#24-locking-a-lab-computer)
5. [2.5 The process guard](#25-the-process-guard)
6. [2.6 The network rules](#26-the-network-rules)
7. [2.7 The classroom protocol](#27-the-classroom-protocol)
8. [2.8 Left, stopped suddenly, or no contact](#28-left-stopped-suddenly-or-no-contact)
9. [2.9 Files: the Exam folder, backups, hand-in](#29-files-the-exam-folder-backups-hand-in)
10. [2.10 App profiles](#210-app-profiles)
11. [2.11 The teacher's data](#211-the-teachers-data)
12. [2.12 Trust: teacher licence and the teacher's key](#212-trust-teacher-licence-and-the-teachers-key)
13. [2.13 Project structure](#213-project-structure)
14. [2.14 Commands](#214-commands)
15. [2.15 Where to add things](#215-where-to-add-things)

---

## 2.1 Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **One Electron app** for students and teachers; teacher mode is switched on by a licence (F-44) | One install, one build, one update feed |
| D2 | **Every Windows call goes through a port** (`src/application/ports`: `lab-computer.ts`, `guard.ts`): koffi in the app, a fake in tests | The rules are tested on any computer; only the thin adapter needs Windows (§2.13) |
| D3 | **A Windows service, ExamMode Guard**, does the admin-only jobs and **owns the journal**. It is its own program, `ExamModeGuard.exe` (TypeScript built as a Node single-executable application), run by WinSW | A normal app can't change the firewall or machine policies; the Guard still runs when ExamMode is killed (F-20, N-04) |
| D4 | **The rules live in pure TypeScript** (`src/domain`, and the messages in `src/contracts`): the student state machine, the process decision, the stop classification, the protocol | The parts that decide right and wrong are the most tested and depend on nothing |
| D5 | **The teacher's laptop is the authority.** Students' computers report; the teacher's laptop decides who is in, who left and who may come back | A lab computer can be tampered with; the teacher's laptop is in the teacher's hands (R7) |
| D6 | **The exam bar holds the top of the screen** (like the taskbar): maximised apps fill the space under it. With Explorer stopped there is no AppBar to be, so ExamMode sets the screen's work area itself (M4) | Word and VS Code stay normal windows; nothing has to be drawn over them (F-09, F-11) |
| D7 | **Explorer is stopped during an exam** and started again afterwards | Removes the taskbar, Start, the desktop and most Win-key shortcuts in one step (F-07, F-14), as Safe Exam Browser does |
| D8 | **The firewall blocks all outbound traffic** except ExamMode itself, the teacher's laptop, DNS and DHCP; **the exam browser filters by website** | Firewall rules can't name websites; the browser can. Together: no app reaches the internet, and the browser reaches only the exam's sites (F-10, F-23) |
| D9 | **Every change is journaled before it is made**, and undone in reverse order | The computer always goes back to normal (N-04, R6) |
| D10 | **ExamMode can only be ExamMode.** It is installed for the whole computer in Program Files. Its Electron fuses are set: `RunAsNode`, `EnableNodeOptionsEnvironmentVariable` and `EnableNodeCliInspectArguments` off; `OnlyLoadAppFromAsar` and `EnableEmbeddedAsarIntegrityValidation` on. Only one copy runs at a time | The firewall lets ExamMode.exe through; without the fuses a student could run any script *as* ExamMode.exe and reach the internet |

## 2.2 Processes and layers

```
┌──────────────────────────────── a lab computer ─────────────────────────────────┐
│                                                                                 │
│  ExamMode.exe (the student's session)                                           │
│  ├─ main process ── src/application/student, put together in src/main            │
│  │    ├─ session client   ── WebSocket to the teacher, heartbeat every 2 s      │
│  │    ├─ lockdown         ── asks the Guard; AppBar; clipboard; checks           │
│  │    ├─ process guard    ── src/domain/guard decides; Windows closes (§2.5)     │
│  │    ├─ app launcher     ── profiles → start Word, VS Code… in the Exam folder │
│  │    ├─ exam browser     ── only if the exam has websites; URL filter (§2.6)   │
│  │    └─ files            ── Exam folder, backups, hand-in (§2.9)               │
│  ├─ hook worker ── koffi: low-level keyboard hook + window-event hook (R1)      │
│  └─ renderer (React + shadcn) ── join, checks, waiting, exam bar, dialogs        │
│             ▲ 127.0.0.1:47802 — the caller found from the connection (§2.4)     │
│  ExamModeGuard.exe (Windows service, LocalSystem) ── src/guard                  │
│       journal · firewall · machine & user policies · Explorer · watchdog         │
└──────────────────────────────────────┬──────────────────────────────────────────┘
          UDP broadcast :47801 (find)  │  HTTP + WebSocket :47800 (everything else)
┌──────────────────────────────────────▼──────────────────────────────────────────┐
│  the teacher's laptop (Windows or macOS) — ExamMode in teacher mode             │
│  ├─ main process ── src/application/teacher, put together in src/main            │
│  │    ├─ classroom server ── runs, attempts, the rules of §2.8, hand-ins        │
│  │    ├─ beacon           ── announces open runs every 2 s                      │
│  │    └─ store            ── SQLite (Drizzle): classes, exams, runs, events     │
│  └─ renderer (React + shadcn) ── make an exam, lobby, live view, timeline, end  │
└─────────────────────────────────────────────────────────────────────────────────┘
```

**Layers and their imports.** The arrows point inwards: a rule never knows how it is stored, sent or shown.

```
domain ◄── contracts ◄── application (its ports) ◄── infrastructure ◄── the programs: main, guard
   ▲           ▲
   └───────────┴── renderer, preload
```

| Layer | Is | May import | Never imports |
|---|---|---|---|
| `src/domain/**` | the rules, pure | `src/domain`, `zod` | everything else: Node, `electron`, `koffi`, React, the DOM |
| `src/contracts/**` | what is said between programs: the classroom's messages and routes (`network`), the screens' calls (`ipc`), the Guard's channel (`guard`) | `domain`, `zod` | as above |
| `src/application/**` | the use cases: the run, the desk, the student's flow, the lock, the Guard's work, the licence. What they need of the system is a **port** in `application/ports` | `domain`, `contracts`, its ports | Node, `ws`, `koffi`, `electron`, `infrastructure` |
| `src/infrastructure/**` | the adapters behind the ports: `windows`, `network`, `persistence`, `fs`, `crypto`, `guard` | `domain`, `contracts`, `application/ports` | the use cases themselves, `electron`, React |
| `src/main/**` | ExamMode, the program. `compose/` puts the use cases and the adapters together without Electron — the tests and the simulated classroom build from it too; `shell/` is the Electron glue | all but the renderer | React |
| `src/guard/**` | ExamModeGuard, the program | `domain`, `contracts`, `application`, `infrastructure` | `electron`, React, `src/main` |
| `src/renderer/**`, `src/preload/**` | the screens, and their bridge | `domain`, `contracts`, React, shadcn (`src/renderer/components/ui`) | Node, `application`, `infrastructure` (only the preload API) |

ESLint enforces it (`eslint/layers.mjs`), with planted bad imports as tests. No file is let off.

## 2.3 An exam from start to end

```
Teacher laptop                         Lab computer (ExamMode)                    Guard
──────────────                         ───────────────────────                    ─────
open run → beacon "Y10 ICT, Ms Leak"
                                        hears beacon → 01 lists it
                                        join(name, code) ───────────────►
◄── check name in class, not taken, code ok
attempt = checking ──────────────────►  token
                                        checks (§2.4 step 1) → 02 ── checks ──►
                                        "close Chrome, Discord, Notepad?" (student)
                                        lock(examPlan) ─────────────────────────► journal + apply
                                        AppBar, hooks, process guard on → 03
◄── ready
Start ──────────────────────────────►   started(endsAt) → 04; copy given files
                                        heartbeat every 2 s ─────────►
                                        events (app closed, page blocked) ────►
                                        backup every 2 min (changed files) ───►
                                        Hand in → files ───────────────►
◄── verify SHA-256 → receipt ─────────►  09b receipt
                                        Finish → unlock ────────────────────────► undo journal
                                        delete the Exam folder (after the receipt)
```

## 2.4 Locking a lab computer

### Step 1: checks (F-04, F-05), no changes yet

| Check | How |
|---|---|
| One screen | `screen.getAllDisplays().length === 1`; `display-added` is watched during the exam too (it becomes a warning) |
| No remote control | `GetSystemMetrics(SM_REMOTESESSION)`; processes on the remote-tools list (AnyDesk, TeamViewer, RustDesk, Quick Assist, Chrome Remote Desktop, VNC servers) |
| Not a virtual machine | the computer's maker and model and the BIOS (`Win32_ComputerSystem`, `Win32_BIOS`: VMware, VirtualBox, QEMU, Hyper-V *Virtual Machine*, Parallels) |
| Apps to close | the process guard's decision (§2.5) for every process with a visible window; unsaved hints from window titles (`*`, `•`) |

### Step 2: the plan

`src/domain/lockdown/plan.ts` turns the exam's rules and profiles into a **lockdown plan**, a list of reversible changes. It is pure, so it can be tested.

| Change | Done by | Undone by |
|---|---|---|
| Firewall: switched on on every profile; our rules; outbound blocked except ExamMode, the teacher, DNS, DHCP (§2.6) | Guard | removing our rules; restoring each profile's state and default outbound action |
| User policies (HKU\\\<user SID\>): `DisableTaskMgr`, `DisableLockWorkstation`, `DisableChangePassword`, `NoLogoff`, `NoRun`, `NoWinKeys` | Guard | restoring the saved values (or deleting what we added) |
| Machine policies: `AllowClipboardHistory=0`, `AllowCrossDeviceClipboard=0`, `HideFastUserSwitching=1`, Copilot and Recall off | Guard | as above |
| Each app profile's policies (Office's connected experiences off, …) | Guard | as above |
| Explorer stopped | Guard | starting `explorer.exe` in the user's session (`WTSQueryUserToken` + `CreateProcessAsUser`) |
| ExamMode starts when Windows starts (`Run` key) during the exam (F-20) | Guard | replaced by a one-time `RunOnce … --resume` if the student stopped suddenly (below); otherwise deleted |
| The work area under the exam bar; the keyboard hook; the process guard's loop; the kiosk window; the clipboard emptied | ExamMode | ExamMode (they end with the process; Explorer sets the work area again when it starts) |

### Step 3: the journal (D9, N-04)

`C:\ProgramData\ExamMode\journal.json`. The Guard writes each change *before* making it, one entry a line: `{ id, kind, target, before, after, at }`. A last line cut short by a crash is left out when the journal is read: its change was never made. Then:

- **unlock** (hand-in, leave, end, the teacher's *unlock*) → undo every entry in reverse order → delete the journal;
- **ExamMode's process ends without unlocking** (the Guard watches its process handle) → the Guard reports *stopped suddenly* to the teacher (§2.8), undoes the journal, then **starts ExamMode again** in the user's session with `--resume <run>`. ExamMode joins, is refused, and shows 10 (F-20);
- **at every boot**, the Guard undoes a journal that is still there; its `RunOnce … --resume` entry brings ExamMode back to 10 when Windows has started.

So a computer is never left locked with no ExamMode on it, and a student who stopped suddenly always sees why. If the teacher lets them back in (F-18), ExamMode simply locks again.

**ExamMode ↔ Guard:** the Guard listens on `127.0.0.1:47802`, which only this computer can reach (a named pipe made by a service can't be written to by an ordinary account). One JSON message a line: `lock`, `unlock(secret)`, `status`, `watch(…, teacher, token)`. The Guard makes the plan itself, from what `lock` says the exam needs (§2.12a).

- **The Guard knows who asks.** Windows says which process owns the other end of the connection; it is heard only if its program is the installed `ExamMode.exe` in Program Files, which only an administrator can change.
- **ExamMode knows who answers,** in the same way, before it says a word: another program could listen on that port while the Guard is away, and be told the secret. An ordinary account may not open the system's processes, so their program is asked for by number (`src/infrastructure/windows/program.ts`). If it isn't `ExamModeGuard.exe`, or Windows doesn't say, the computer isn't locked and the check *The Guard* fails.
- **Only who locked can unlock:** the secret is made by ExamMode for each lock and never leaves its memory. The token (from `watch`) lets the Guard's `stopped` prove which attempt it is about.
- **The channel has limits:** a message is 64 KB at most, a connection that says nothing for a minute is closed, and there are 100 at once at most.
- **The journal's folder** belongs to the system and the administrators, and nobody else can open it. A folder, a link or a journal that another account put there first is moved aside (`….not-ours-…`, for an administrator to look at) and never undone.

## 2.5 The process guard

The question for every window that appears: **may it stay?** It is decided in `src/domain/guard/decide.ts`, a pure function.

```ts
decide(proc: ProcInfo, ctx: { allowed: AppProfile[]; ancestors: ProcInfo[]; always: SystemList; env: Env; self: string[] }): Decision
// ProcInfo: { pid, image (full path), signer?, product?, hasWindow, parentPid }
// env: the account's environment variables, for %ProgramFiles% in a profile's paths; self: the installed ExamMode.exe and ExamModeGuard.exe
// Decision: { allow: true, why } | { allow: false, why, kind: 'app' | 'remote' | 'browser' }
```

**Rules, in order:**
1. Windows' own processes on the **system list** (`dwm.exe`, `ctfmon.exe`, `TextInputHost.exe`, the IME…) are allowed. The list is data, matched by path in `%SystemRoot%` and signer *Microsoft Windows*, and made from the recordings in M0. Windows' own apps that are a way out (Search, Settings, Widgets) aren't on it.
2. **ExamMode** itself (the installed copy, D10) is allowed.
3. A process that **matches an allowed profile** (signer + file name + path pattern) is allowed.
4. A process whose **ancestor matches an allowed profile** is allowed if that profile allows its children (`python.exe` from VS Code), and it is never a browser or remote tool. Browsers and remote tools are known by file name *or product name*, so a browser renamed `python.exe` is still a browser.
5. Anything else **with a visible window** is closed: `TerminateProcess` and an `appClosed` event. Background processes are closed only if they are on the **always-close list** (remote tools, local AI runners such as Ollama and LM Studio, screen recorders).

**How fast (N-02):** every 500 ms the loop lists the processes and their windows (about 1 ms) and asks `decide()`. On real Windows, Notepad was closed about 0.5 s after it was started, so the window-event hook of M0's spike isn't used. Who made a program is asked once per file and remembered by its path and timestamp; a program that no publisher could make allowed is closed without asking.

**Keyboard (F-14):** a `WH_KEYBOARD_LL` hook in the hook worker swallows LWin/RWin, Ctrl+Esc, Alt+Esc and Alt+Space on the bar, and passes everything else through. Ctrl+Alt+Del can't be hooked, so the user policies in §2.4 empty its screen of Task Manager, Lock, Switch user and Sign out.

**Alt+Tab:** left alone. Every window it could reach is allowed (rule 5), so it moves only between the exam's windows.

## 2.6 The network rules

| Layer | What it allows | How |
|---|---|---|
| **Firewall** (Guard) | `ExamMode.exe` and `ExamModeGuard.exe` to the teacher's laptop; `ExamMode.exe` to the internet on ports 80 and 443 **only when the exam has websites**; DNS (through Windows' DNS Client service) and DHCP; nothing else | our own rule group `ExamMode`; the profile's default outbound action set to *block* for the exam and restored afterwards; the school's rules untouched (R8) |
| **Exam browser** (ExamMode) | only the exam's websites: a whole site (`docs.python.org/*`) or one page | `session.webRequest.onBeforeRequest` on the browser's own partition: the main frame, frames and fetches are checked against the list. A blocked main-frame navigation shows *This page isn't part of the exam* (07b) and sends a `pageBlocked` note. When the teacher adds a site, the teacher's laptop opens it once and records the other hosts it loads (fonts, its CDN): these are allowed for the site's files, never as pages |
| **ExamMode's own traffic** | the teacher's laptop | — |

The exam browser exists **only when the exam has websites** (Q14). With the questions on paper, the default, there is no browser window, no *Questions* button, and ExamMode reaches only the teacher's laptop.

Each tab's page is a view in the browser's own partition, with no access to ExamMode; the strip above it (tabs, back, forward, the address shown but not typed) and *This page isn't part of the exam* are ExamMode's own screens. Every request is decided by `src/domain/browser/sites.ts`.

The browser window has no address box, no DevTools, no downloads, no extensions, no pop-ups outside the list, and its own partition that is wiped at the end.

**The teacher's laptop** must accept connections on 47800: the first time teacher mode opens a run, ExamMode asks for the system's permission (the Windows Defender Firewall prompt, or macOS's *accept incoming connections*).

## 2.7 The classroom protocol

**Finding exams (F-01):** the teacher's laptop sends a UDP broadcast to port 47801 every 2 s: `{ v, runId, title, teacher, class, port, teacherKeyFp }`. A student's ExamMode listens and lists what it hears. If nothing arrives, the student can type the teacher's computer name.

**Everything else** goes over HTTP + WebSocket on port 47800. Messages are **zod schemas** in `src/contracts/network`, shared by both sides. Every message carries `v` (the protocol version), and an old client is told to update.

| From student | Meaning |
|---|---|
| `join { runId, studentId, code, pc, instanceId, bootId }` | ask to join; `instanceId` is new for every ExamMode start, `bootId` for every Windows boot |
| `resume { token, instanceId, localLog }` | back after a network gap: the same ExamMode, with its record of the gap |
| `checks { results }` | the checks of 02 |
| `ready` | locked |
| `beat { seq, front }` | every 2 s: the app in front |
| `event { kind, details }` | `appClosed`, `pageBlocked`, `displayAdded`, `ruleChanged` … |
| `leave` | the student confirmed 08 |
| `backup` / `handIn` (HTTP, multipart) | files with their SHA-256 |

| From teacher | Meaning |
|---|---|
| `joined { token, attempt }` / `refused { reason }` | the reply to `join`; `reason` is `codeWrong`, `nameTaken`, `left` … |
| `start { endsAt }`, `time { endsAt }` | start; added time |
| `end`, `unlock` | the teacher's decisions: hand in now (time up, or *End the exam*); unlock. **Let back in** reaches an ExamMode that waits after `refused { left }` as `joined`, on the connection it asked on |
| `receipt { code, files }` | the hand-in was checked |

**The server's addresses** (`src/infrastructure/network/server.ts`):

| Address | For |
|---|---|
| `GET /exams` | the open runs, as the beacon announces them: what a typed-in computer name is asked (F-01) |
| `GET /runs/<run>/students` | the class list to pick a name from (F-02); an email only where a name is shared |
| `WS /ws` | `join` or `resume` first, then the messages above |
| `GET /runs/<run>/files/<name>` | a file the teacher gives every student (F-33): only with the token of one of the run's attempts |
| `POST /stopped` | the Guard's `stopped` |
| `POST /upload` | a backup or a hand-in, multipart: `meta` (who, which files, their SHA-256) first, then the files as `f0`, `f1` … Nothing is taken before `meta` has an attempt's token |

**The code** has four digits, so after five wrong ones a computer waits a minute (F-03).

**Guard → teacher:** a single `stopped { token, pc, instanceId, at }` sent over HTTP when ExamMode's process ends without unlocking; the token (from `watch`) proves which attempt it is about. It is what makes 13b's *stopped suddenly* certain, and not just *no contact*.

## 2.8 Left, stopped suddenly, or no contact

This is the rule behind F-15, F-18, F-19 and F-20, a pure function on the teacher's side: `src/domain/session/attempt.ts`.

| What the teacher's laptop sees | State | Why |
|---|---|---|
| `leave`, `stopped` or a lost connection **before Start** (*checking* or *ready*) | back to **not joined** | the exam hadn't started; they can join again (F-18) |
| `leave` | **left** (*pressed Leave*) | the student confirmed |
| the Guard's `stopped` | **left** (*stopped suddenly*) | ExamMode's process ended without unlocking (Q5) |
| no `beat` for 10 s | **no contact** | could be the network (Q6); nothing is decided yet |
| `resume` with the attempt's token and the **same** `instanceId` | **in the exam** + a *gap* in the log, with its `localLog` | ExamMode ran all along: not leaving |
| `join` with a **new** `instanceId` while the attempt was *in the exam* or *no contact* | **left** (*stopped suddenly*) + the join **refused** (*waiting for you*) | ExamMode was restarted, so it had stopped; a new `bootId` adds *the computer was restarted* |
| `join` on any computer when **left** | **refused**, the teacher told (*asks to come back*) | F-18 |
| the teacher's **Let back in** | the pending join is accepted → **in the exam**; the time out of the exam is logged | F-40 |

The **students' clocks aren't trusted.** `endsAt` comes from the teacher, and each client measures the offset to the teacher's clock when it joins.

## 2.9 Files: the Exam folder, backups, hand-in

- **Exam folder:** `C:\Users\<shared user>\Documents\ExamMode\<run>\<student>\`, made at Start and filled with the given files. Allowed apps open in it (profiles pass it as the working folder or argument). *Exam folder* in the bar opens a read-only list of it inside ExamMode, not File Explorer.
- **Backups (F-22):** every 2 minutes ExamMode sends the files that changed (by size + modified time, then SHA-256) to the teacher's laptop. The teacher keeps the latest copy per file.
- **Hand-in (F-16):** ExamMode asks each open allowed app to save (Office through its profile's save command; otherwise a prompt in 09). It sends every made or changed file. The teacher's laptop checks every SHA-256, stores the files in `Hand-ins\<exam and date>\<student>\`, and answers with a **receipt**: 6 characters from the hash of (run, student, file hashes), shown as `HX7-29Q`.
  *As built (M5):* Office's save command isn't built; 09 tells the student which apps are still open and which file a window's title marks as not saved. Once the teacher's laptop has the work, the exam's apps are closed, then the Exam folder is removed: an app open in the folder keeps Windows from removing it.
- **Leaving / stopped suddenly:** the latest backup *is* the hand-in, marked as such (14). On *Leave*, ExamMode sends a last backup first.
- **Backups that aren't in the hand-in** (a file deleted since, or put back as it was given) are moved to `Earlier backups\` in the student's folder: kept, but apart.
- **A file's name** comes from a lab computer, so it is checked before it is written: inside the student's folder, and storable on Windows and macOS (`src/domain/files/names.ts`). An app's lock files (`~$Report.docx`) are never sent.
- **Afterwards (F-21):** ExamMode deletes the Exam folder only once the teacher has confirmed it has the files: a receipt, including the automatic hand-in at time up or *End the exam*. A folder left behind by a crash is deleted by the next ExamMode start, once the teacher confirms it has the files.

## 2.10 App profiles

Data files in `profiles/*.json`, checked by a zod schema in `src/domain/profiles`:

```json
{
  "id": "vscode",
  "name": "VS Code",
  "match": { "files": ["Code.exe"], "signer": "Microsoft Corporation", "paths": ["%LOCALAPPDATA%\\Programs\\Microsoft VS Code", "%ProgramFiles%\\Microsoft VS Code"] },
  "launch": { "args": ["--user-data-dir", "{examProfile}/data", "--extensions-dir", "{examProfile}/ext", "{examFolder}"] },
  "prepare": [{ "copyExtensions": ["ms-python.python"] }, { "settings": { "telemetry.telemetryLevel": "off", "extensions.autoUpdate": false, "chat.disableAIFeatures": true } }],
  "policies": [],
  "children": { "allow": ["python.exe", "py.exe", "conhost.exe", "powershell.exe", "cmd.exe"], "never": ["browser"] },
  "save": "none"
}
```

| Profile | What it turns off |
|---|---|
| Word, Excel, PowerPoint, Access, Project | connected experiences, Copilot, add-ins, online templates and pictures, sign-in, *Open from cloud* (Office policies under `HKU\<SID>\Software\Policies\Microsoft\Office\16.0`) |
| VS Code | its own profile folder (the JSON above), allowed extensions only, no Copilot, Settings Sync, Live Share or extension installs |
| Python IDLE, Thonny | Thonny's package installs; children: their Python |
| OneEditor, MicroLab | update checks; MicroLab's PyPI installs; later an `--exam` argument (Q10) |
| *no profile* | only allowed to run: matched by its .exe path and signer; no policies |

**The app inventory (F-31a):** each lab computer's ExamMode reads its installed apps (the uninstall registry keys and App Paths) and, once a student has joined on it, tells that teacher's laptop (`POST /inventory`, with the student's token — so nobody else on the network can fill the list; the computer's name is the attempt's, not the report's): the exam profiles whose app is there, and the other apps with their program's place — never a browser, a remote tool, an AI app or a recorder. The teacher's laptop keeps the last report per computer, which gives *on 24 of 26 computers*.

## 2.11 The teacher's data

SQLite in the teacher's app data folder, through Drizzle. SQLite is Node's own (`node:sqlite`, in Electron too), so there is no native module to build. The tables are in `src/infrastructure/persistence/schema.ts`; `npm run db:generate` writes the next migration, which is part of the program.

| Table | Columns (main) |
|---|---|
| `classes` | id, name |
| `students` | id, classId, name, email? (unique in a class), number? |
| `exams` | id, title, teacher, classId, minutes, apps (json: profile ids + custom apps), websites (json), rules (json), updatedAt |
| `exam_files` | examId, name, bytes, sha256 |
| `runs` | id, examId, code, folder, openedAt, startedAt, extraMinutes (added for everyone; the end is worked out), endedAt |
| `attempts` | id, runId, studentId, state, token, pc, instanceId, bootId, joinedAt, checks, leftAt, leftHow, asksBack, mayReturn, extraMinutes, warnings, handedInAt, handedInHow, receipt — when it was last heard from is not kept: it is counted again after a restart (N-05) |
| `events` | id, runId, studentId?, pc?, at, kind, details (json) — **append only** |
| `handin_files` | attemptId, name, bytes, sha256, kind (`handIn` · `timeUp` · `ended` · `backup`), at — the latest copy of each file |
| `inventory` | pc, apps (json), at |

## 2.12 Trust: teacher licence and the teacher's key

As in MicroLab (its Rev 16, §1.16), reusing its author key and `npm run licence` tool:

1. The **author's public key** is built into ExamMode. The private key stays on the author's computer.
2. *I'm a teacher…* makes a key pair on the teacher's laptop and sends a request. The author signs a **teacher licence** (`.emlicence`).
3. The teacher's laptop **signs its beacon and its replies**. A student's ExamMode checks the author's signature on the licence and the teacher's signature on the messages, and **pins the teacher's key for the run**, so another laptop can't take over a run halfway through (F-44).

*As built (M7):* MicroLab's tool and key didn't exist yet, so these are ExamMode's own (`scripts/licence/`, `src/domain/trust/`); the author's public keys, the withdrawn licences and the request address are build settings in `src/domain/trust/author.json`.

- **Keys:** Ed25519. A signature is over `what\n` + the value's canonical JSON (keys in order), so a signature made for one kind of message can't be shown as another.
- **The teacher's key** is made by *I'm a teacher…* and kept in the settings folder, its private half sealed by the system's keychain (Electron's `safeStorage`) — no passcode. The request is text for an email; the licence (`.emlicence`) is JSON: `{ v, app, id, name, school, key, issuedAt, sig }`.
- **Teacher mode** is having a licence for this computer's key: ExamMode then starts as the teacher's.
- **The beacon** (and `GET /exams`) carries the licence and the teacher's signature on everything else in it. A lab computer lists an exam only when the author signed the licence and the licence's key signed the beacon; that key is pinned for the run.
- **Messages to a student** carry a count `n` and a signature over `{ nonce, msg }`, where `nonce` is the random word the student sent with that connection's `join` or `resume`. A message that isn't the pinned key's, for this connection, with a higher count, is ignored — whatever it says.
- **The answer to `POST /upload`** carries a signature over `{ token, kind, files }`: without it nothing counts as backed up or handed in.
- **Not signed:** the class list; anything a student's ExamMode sends (R7).
- **A development build** takes a teacher with no licence and can be one (`--teacher`); `EXAMMODE_REQUIRE_LICENCE=1` makes it as strict as an installed ExamMode, and `EXAMMODE_AUTHOR_KEYS` gives it a test's own author. An installed ExamMode has neither.

## 2.12a What the review before v1.0 changed (M8)

Three reviews of the whole code (security, maintainability, scalability) and what was done about them are in `docs/acceptance/M8.md`. What they changed in the design:

- **ExamMode ↔ Guard.** The Guard is never handed a plan. `lock` carries only what an exam needs — the run's id (a UUID), the account's SID, the teacher's IPv4 address and port, whether the exam has websites, the ids of the built-in profiles — each checked; the Guard makes the plan itself (`planAsked`), for the program that asked *as the Guard saw it*. Who is asking is found from the connection (Windows' table of connections and their processes, `src/infrastructure/windows/tcp.ts`), not from what the caller says. The journal's folder is closed to every account but the system and the administrators. An unlock that can't undo everything keeps its secret and keeps trying.
- **The classroom server.** Every string and list of the protocol has a size. An upload has limits: files per request, bytes per file and per request, bytes kept per student, room left on the disk. A hand-in lists every file and carries only the ones the laptop doesn't have from a backup. Files go up in parts (200 files or 64 MB). A connection that doesn't join is closed; a join in the name of a student whose ExamMode is alive is refused. A failure to keep files is a 500 and an event for the teacher, not a silent retry.
- **Trust.** The signed announcement carries the laptop's own addresses, and counts only when it comes from one of them. A connection's signatures are bound to exactly the join they answer (the student's random word, the run, the student, the computer, the ExamMode). The exam a lab computer remembers is kept with its announcement and checked again, not believed.
- **The teacher's state.** Brought up to date at most four times a second, from what changed: the classes, exams and lab apps are read once; the run's events from where they were last read; a student's kept files when some were taken.
- **An installed ExamMode** reads none of the development switches, has no menu and no developer tools, and its windows aren't closed by a key while the computer is locked. What goes wrong is written to `exammode.log` in its settings folder.
- **Layers, enforced by ESLint:** §2.2's, since revision 11. The screens' calls are one list (`src/contracts/ipc/calls.ts`) checked against the API types and the handlers; the event kinds are one list (`src/domain/exam/events.ts`) checked against the feed's words.

## 2.13 Project structure

```
exammode/
├── design/                     # the approved prototype (build.py, src/, screens/)
├── docs/                       # 01 requirements, 02 architecture, MILESTONES, acceptance/
├── profiles/                   # app profiles (§2.10) — data
├── src/
│   ├── domain/                 # the rules: pure TypeScript (D4)
│   │   ├── session/            # attempt state machine, stop classification (§2.8), time
│   │   ├── guard/              # decide() (§2.5), system and always-close lists, the keys
│   │   ├── lockdown/           # the checks, the plan (§2.4), journal entries and their undo
│   │   ├── profiles/           # profile schema, matching, launch arguments, the inventory
│   │   ├── files/              # changed files, names, batches, receipt codes
│   │   ├── browser/            # the exam's websites: what the exam browser opens (§2.6)
│   │   ├── exam/               # event kinds, class lists, the log as a spreadsheet
│   │   └── trust/              # the licence and its request; the author's build settings
│   ├── contracts/
│   │   ├── network/            # zod messages (§2.7), the routes and their errors
│   │   ├── ipc/                # the screens' state and calls
│   │   └── guard/              # the Guard's channel
│   ├── application/            # the use cases, tested with fakes or real adapters
│   │   ├── ports/              # what they need of the system: store, files, network, Windows, signatures
│   │   ├── teacher/            # desk (what the screens show), classroom (a run), library, exam form, seats, files
│   │   ├── student/            # flow (what the screens show), session, exam, the lock and its rules, launcher
│   │   ├── guard/              # the Guard's work: the journal before each change, undo, the watchdog
│   │   └── licence/            # the teacher's key and licence on this laptop
│   ├── infrastructure/         # the adapters behind the ports
│   │   ├── windows/            # koffi, reg, netsh: windows, processes, hooks, registry, firewall, Explorer
│   │   ├── network/            # the server, the beacon, discovery, the client of a teacher's laptop
│   │   ├── persistence/        # SQLite through Drizzle: schema, migrations, store
│   │   ├── fs/                 # Hand-ins, the Exam folder, files to give, apps' settings
│   │   ├── crypto/             # Ed25519: signing and checking licences, announcements, messages
│   │   └── guard/              # the channel's two ends, the journal file
│   ├── main/
│   │   ├── compose/            # use cases + adapters, without Electron
│   │   └── shell/              # Electron glue: windows, IPC, the exam browser's views — proven by e2e
│   ├── guard/                  # ExamModeGuard.exe, the Windows service
│   ├── preload/
│   └── renderer/
│       ├── components/ui/      # shadcn/ui components (generated, themed)
│       └── screens/            # student/ (01–10b), teacher/ (11–14)
├── tests/
│   ├── support/                # helpers the tests share
│   ├── unit/                   # domain, contracts, crypto; the lock's rules on a computer made of plain data
│   ├── integration/            # server ↔ simulated students on localhost; the use cases with real adapters; the Guard
│   ├── windows/                # real Windows (CI, a lab computer): windows, hooks, firewall, registry, the Guard's channel
│   ├── acceptance/             # whole stories with simulated students (§MILESTONES 3); the load test
│   ├── component/              # React screens with Testing Library
│   └── e2e/                    # Playwright for Electron
├── spikes/                     # M0 only; never imported by src/
└── scripts/                    # packaging, licences, simulated classroom
```

## 2.14 Commands

| Command | Does |
|---|---|
| `npm run dev` | ExamMode in development, as a lab computer; `EXAMMODE_MODE=teacher npm run dev` in teacher mode with no licence (a development build only; an ExamMode with a licence is the teacher's by itself, M7). Nothing is locked before M4 |
| `npm run class -- --students 30 --minutes 10 --speed 20` | a **simulated classroom**: a teacher's side and 30 fake students joining, working, losing the network, crashing, handing in; it prints the log as it happens |
| `npm run db:generate` | after changing a table in `schema.ts`: writes the next migration |
| `npm test` | unit tests |
| `npm run test:all` | unit · integration · acceptance · component (· windows on Windows) |
| `npm run e2e` | build, then Playwright |
| `npm run check:quick` | lint · type-check · unit — the `pre-commit` hook |
| `npm run check` | lint · type-check · `test:all` with coverage · build — must pass before every merge into `main` |
| `npm run check:win` | `check` + the `windows` tests — on GitHub's `windows-latest` (as admin), or any Windows computer |
| `npm run dist` | the installers: Windows (NSIS, for the whole computer: ExamMode + the Guard service, needs admin) and macOS (a signed `.dmg`, teacher side) |
| `npm run unlock` | **emergency**: run as admin on a lab computer to undo a journal by hand |

## 2.15 Where to add things

| To add | Change |
|---|---|
| An app profile | a JSON file in `profiles/` + a test that its `match` finds the app's recorded process info (`tests/fixtures/procs/`) |
| A shortcut to block | `src/domain/guard/keys.ts` + its test |
| A background app to always close | `src/domain/guard/lists.ts` + its test |
| A message | `src/contracts/network/messages.ts` (bump `v` if old clients can't ignore it) + both handlers + an integration test |
| An address of the server | `src/contracts/network/http.ts`, then `src/infrastructure/network/server.ts` (it only carries; the decision is the run's) |
| Something a rule needs of the system | a port in `src/application/ports`, its adapter in `src/infrastructure`, and one line in `src/main/compose` |
| A lockdown change | `src/domain/lockdown/plan.ts` (with its undo) + its executor in `src/infrastructure/windows/system.ts` + a windows test that applies and undoes it |
| A screen | prototype first, then `src/renderer/...` with shadcn components |
