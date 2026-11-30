import { MAX_NAME, type Run, type Score } from "./leaderboard.ts";
import { account, type Operator, scoreboard } from "./scoreboard.ts";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function formatScore(s: Score): string {
  return `${s.turns} turns · ${s.seconds.toFixed(1)}s`;
}

const INTRO_SEEN_KEY = "dungeon-operator:intro-seen";

function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberIntro(): void {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    // Private mode: show it again next time, no harm done.
  }
}

const CONTROLS: [string, string][] = [
  ["Gravity", "Low gravity: higher jumps, but slimes float into his face. Heavy: short jumps."],
  ["Time of day", "Skeletons walk at night. The sun door opens only at dawn."],
  ["Torch", "Dim light shows secret passages, and brings bats. Brighten it and they leave."],
  ["Tempo", "Speeds up the music and everything else."],
  ["Big red button", "Starts a run, then drops a boss. Bosses carry crowns. Gates like crowns."],
];

export class Hud {
  private readonly intro = el("dialog", { className: "intro" });
  private readonly toast = el("div", { className: "toast", role: "status" });
  private toastTimer: number | undefined;
  private onStart: () => void = () => {};
  private readonly weather = el("div", { className: "weather-tag" }, [
    "Window: waiting for you to sit down…",
  ]);
  private readonly faxLive = el("div", { className: "sr-only", role: "status" });
  private readonly dialog = el("dialog", { className: "board" });
  private readonly boardList = el("ol", { className: "board-list" });
  private readonly boardStatus = el("p", { className: "board-status" });
  private readonly boardTitle = el("h2", {}, ["Fewest knob turns"]);
  private readonly winner = el("div", { className: "winner" });
  private readonly form = el("form", { className: "board-form" });
  private readonly nameInput = el("input", {
    type: "text",
    maxLength: MAX_NAME,
    required: true,
    placeholder: "YOUR NAME",
    autocomplete: "off",
    name: "operator",
  });
  private highlight = -1;
  private readonly accountBox = el("div", { className: "account" });
  private operator: Operator | null = null;

  constructor(root: HTMLElement) {
    const help = el("div", { className: "help" }, [
      el("h1", {}, ["Dungeon Operator"]),
      el("p", {}, [
        "You run the dungeon, not the hero. Drag the knobs and sliders. Press the big red button.",
      ]),
      el("p", { className: "help-keys" }, ["Fewest knob turns wins."]),
    ]);
    const boardButton = el("button", { type: "button" }, ["Leaderboard"]);
    boardButton.addEventListener("click", () => this.openBoard(null));
    const howButton = el("button", { className: "secondary", type: "button" }, ["How to play"]);
    howButton.addEventListener("click", () => this.openIntro());
    const topRight = el("div", { className: "top-right" }, [
      this.accountBox,
      howButton,
      boardButton,
    ]);
    this.buildIntro();

    const close = el("button", { className: "board-close", type: "button" }, ["Close"]);
    close.addEventListener("click", () => this.dialog.close());
    this.dialog.append(this.boardTitle, this.winner, this.boardStatus, this.boardList, close);

    root.append(help, this.weather, topRight, this.toast, this.faxLive, this.dialog, this.intro);
    void this.loadAccount();
  }

  /** Who's signed in; and a run won just before signing in gets saved now. */
  private async loadAccount(): Promise<void> {
    if (!account) return;
    this.operator = await account.current();
    this.renderAccount();
    const pending = account.takePendingRun();
    if (pending && this.operator) this.openBoard(pending);
  }

  private renderAccount(): void {
    if (!account) return;
    if (!this.operator) {
      const signIn = this.githubButton("Sign in with GitHub");
      signIn.addEventListener("click", () => void this.startSignIn(signIn));
      this.accountBox.replaceChildren(signIn);
      return;
    }
    const out = el("button", { type: "button", className: "secondary" }, ["Sign out"]);
    out.addEventListener("click", () => {
      out.disabled = true;
      void account!.signOut().then(() => {
        this.operator = null;
        this.renderAccount();
        this.flash("Signed out. Wins won't be saved until you sign in again.");
      });
    });
    this.accountBox.replaceChildren(
      el("span", { className: "who-am-i", title: "Signed in with GitHub" }, [this.operator.name]),
      out,
    );
  }

  private githubButton(label: string): HTMLButtonElement {
    return el("button", { type: "button", className: "github" }, [label]);
  }

  private async startSignIn(button: HTMLButtonElement, run?: Run): Promise<void> {
    button.disabled = true;
    try {
      await account!.signInWithGitHub(run);
    } catch (err) {
      button.disabled = false;
      this.flash(`Couldn't sign in: ${(err as Error).message}`);
    }
  }

  private buildIntro(): void {
    const start = el("button", { type: "button", className: "intro-start" }, ["Start my shift"]);
    start.addEventListener("click", () => {
      this.intro.close();
      this.onStart();
    });
    this.intro.addEventListener("close", rememberIntro);
    this.intro.append(
      el("h2", {}, ["Dungeon Operator"]),
      el("p", { className: "intro-lead" }, [
        "You run the dungeon, not the hero. He runs right on his own, and you ",
        el("strong", {}, ["can't steer him"]),
        ". No keys, no arrows.",
      ]),
      el("p", {}, [
        "Work the panel on the desk instead: ",
        el("strong", {}, ["drag"]),
        " the knobs and sliders, ",
        el("strong", {}, ["click"]),
        " the switches and the big red button. Get him to the princess.",
      ]),
      el(
        "dl",
        { className: "intro-controls" },
        CONTROLS.flatMap(([name, what]) => [el("dt", {}, [name]), el("dd", {}, [what])]),
      ),
      el("p", {}, [
        el("strong", {}, ["The fax"]),
        " prints his requests. Do what it asks within 12 seconds or his morale drops. At zero, he quits.",
      ]),
      el("p", { className: "intro-score" }, [
        "Every drag or press that changes the dungeon is one knob turn. ",
        el("strong", {}, ["Fewest turns wins."]),
      ]),
      start,
    );
  }

  /** Called when the intro's start button is pressed. */
  setOnStart(fn: () => void): void {
    this.onStart = fn;
  }

  /** Show the intro on a first visit. */
  showIntroIfNew(): void {
    if (!introSeen()) this.openIntro();
  }

  private openIntro(): void {
    if (this.dialog.open) this.dialog.close();
    if (!this.intro.open) this.intro.showModal();
  }

  /** A short message along the bottom of the screen. */
  flash(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.remove("show");
    // Restart the animation even if the same message is already up.
    void this.toast.offsetWidth;
    this.toast.classList.add("show");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove("show"), 2600);
  }

  setWeather(text: string): void {
    this.weather.textContent = text;
  }

  announceFax(text: string): void {
    this.faxLive.textContent = `Fax from the hero: ${text.replace(/\n/g, " ")}`;
  }

  /** True while a dialog is open, so game keys stay out of its way. */
  get isTyping(): boolean {
    return this.dialog.open || this.intro.open;
  }

  showWin(turns: number, seconds: number): void {
    this.openBoard({ turns, seconds });
  }

  private openBoard(run: Run | null): void {
    this.boardTitle.textContent = run ? "You are a winner!" : "Fewest knob turns";
    this.dialog.classList.toggle("won", !!run);
    this.highlight = -1;
    this.form.hidden = true;
    this.winner.replaceChildren();
    this.winner.hidden = !run;
    if (!this.dialog.open) this.dialog.showModal();
    if (run) void this.celebrate(run);
    else void this.renderScores();
  }

  private async celebrate(run: Run): Promise<void> {
    const turns = `${run.turns} knob turn${run.turns === 1 ? "" : "s"}`;
    const note = el("p", { className: "winner-note" }, ["Checking the board…"]);
    this.winner.replaceChildren(
      el("div", { className: "winner-trophy", ariaHidden: "true" }, ["★ ★ ★"]),
      el("p", { className: "winner-line" }, [
        "The hero reached the princess in ",
        el("strong", {}, [turns]),
        ` and ${run.seconds.toFixed(1)} seconds.`,
      ]),
      note,
    );
    void this.renderScores();

    if (account) {
      await this.celebrateOnline(run, note);
      return;
    }

    let makesIt: boolean;
    try {
      makesIt = await scoreboard.qualifies(run);
    } catch (err) {
      note.textContent = `Couldn't reach the leaderboard: ${(err as Error).message}`;
      return;
    }
    if (!makesIt) {
      note.textContent = "Not quite top ten this time. The dungeon thanks you for your service.";
      return;
    }

    note.textContent = "That's a high score. Sign the board:";
    this.nameInput.value = scoreboard.lastName();
    const save = el("button", { type: "submit" }, ["Save score"]);
    this.form.replaceChildren(el("label", {}, [this.nameInput]), save);
    this.form.hidden = false;
    this.winner.append(this.form);
    this.nameInput.focus();
    this.nameInput.select();
    this.form.onsubmit = (e) => {
      e.preventDefault();
      save.disabled = true;
      note.textContent = "Saving…";
      scoreboard
        .save(this.nameInput.value, run)
        .then(({ scores, position }) => {
          this.form.hidden = true;
          this.highlight = position;
          const where = scoreboard.kind === "global" ? "the leaderboard" : "this browser's board";
          note.textContent =
            position >= 0
              ? `Saved: #${position + 1} on ${where}.`
              : "Saved, but it just missed the top ten.";
          this.showScores(scores);
        })
        .catch((err: Error) => {
          note.textContent = `Couldn't save: ${err.message}`;
          save.disabled = false;
        });
    };
  }

  /** Global board: signed in saves under the GitHub name; signed out saves nothing. */
  private async celebrateOnline(run: Run, note: HTMLParagraphElement): Promise<void> {
    if (!this.operator) {
      note.textContent =
        "The dungeon thanks you for your service. Scores are only saved for signed-in operators.";
      const save = this.githubButton("Sign in with GitHub to save this run");
      save.addEventListener("click", () => void this.startSignIn(save, run));
      this.winner.append(save);
      return;
    }
    note.textContent = "Saving to the leaderboard…";
    try {
      const { scores, position } = await scoreboard.save(this.operator.name, run);
      this.highlight = position;
      note.textContent =
        position >= 0
          ? `Saved as ${this.operator.name}: #${position + 1} on the leaderboard.`
          : `Saved as ${this.operator.name}, just outside the top ten.`;
      this.showScores(scores);
    } catch (err) {
      note.textContent = `Couldn't save this run: ${(err as Error).message}`;
    }
  }

  private async renderScores(): Promise<void> {
    this.boardStatus.textContent = "Loading…";
    try {
      this.showScores(await scoreboard.top());
    } catch (err) {
      this.boardList.replaceChildren();
      this.boardStatus.textContent = `Couldn't load scores: ${(err as Error).message}`;
    }
  }

  private showScores(scores: Score[]): void {
    this.boardList.replaceChildren(
      ...scores.map((s, i) =>
        el("li", { className: i === this.highlight ? "mine" : "" }, [
          el("span", { className: "who" }, [s.name]),
          el("span", {}, [formatScore(s)]),
        ]),
      ),
    );
    const scope =
      scoreboard.kind === "global"
        ? "Everyone's best runs."
        : "High scores are saved in this browser only.";
    this.boardStatus.textContent = scores.length
      ? scope
      : "No runs yet. Deliver the hero to get on the board.";
  }
}
