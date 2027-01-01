import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { audio, play } from "./sound";
import { quote, run } from "./store";

// Talking to the studio. What is said stays on the owner's computer: pi-speech hears and speaks there. The owner's page
// reaches it through the studio's commands, a coworker's through the address the studio is shared at.
export interface VoiceStatus {
  supported: boolean;
  ready: boolean;
  downloading?: boolean;
  percent?: number;
  error?: string;
}
const RATE = 16_000;
const LONGEST = 90; // seconds
// A pause this long ends what somebody says after a tap. Holding the key ends with the key.
const PAUSE = 1.5;
const PATIENCE = 7;

export class NoMicrophone extends Error {
  constructor(readonly window: boolean) {
    super(
      window
        ? "This window can't use the microphone."
        : "The microphone is blocked. Allow it with the button beside the address, then try again.",
    );
  }
}

interface Mic {
  context: AudioContext;
  stream: MediaStream;
  node: AudioWorkletNode;
}

export class Voice {
  state: "idle" | "starting" | "listening" | "thinking" = "idle";
  aloud = localStorage.getItem("studio.mute") !== "1";
  // How loud it is, from 0 to 1, while listening.
  level = 0;
  private known?: VoiceStatus;
  private mic?: Promise<Mic>;
  private asleep = 0;
  private chunks: Float32Array[] = [];
  private finish?: () => void;
  private queue: { text: string; voice: string; began?: () => void }[] = [];
  private speaking?: AudioBufferSourceNode;
  private turn = 0;

  constructor(
    private shell: PiGRoamShell,
    private owner: boolean,
    private folder: () => string,
    private changed: () => void,
  ) {}

  async status(): Promise<VoiceStatus> {
    if (this.known?.ready) return this.known;
    if (this.owner) this.known = JSON.parse((await this.command("status")).trim());
    else {
      const res = await this.shell.fetchResponse("/pigrance-voice/status");
      this.known = res.ok ? await res.json() : { supported: false, ready: false };
    }
    return this.known!;
  }
  setup() {
    return this.command("setup");
  }
  private async command(line: string) {
    const { exitCode, output } = await run(this.shell, this.folder(), `.lumon/bin/studio-voice ${line}`);
    if (exitCode !== 0) throw new Error(/Error: (.+)/.exec(output)?.[1] ?? "Voice is not working right now.");
    return output;
  }
  mute(on: boolean) {
    this.aloud = !on;
    localStorage.setItem("studio.mute", on ? "1" : "0");
    if (on) this.hush();
    this.changed();
  }

  // The browser asks for the microphone the first time. It stays open for a moment, so the next words start at once.
  private open() {
    clearTimeout(this.asleep);
    this.mic ??= (async () => {
      // Only a page from this computer or over https has one, and not every app window.
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new NoMicrophone(true);
      const clean = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: clean }).catch((e) => {
        if (e instanceof DOMException && e.name === "NotFoundError")
          throw new Error("No microphone was found.");
        throw new NoMicrophone(!/Chrome|Firefox/.test(navigator.userAgent));
      });
      const context = new AudioContext({ sampleRate: RATE });
      await context.audioWorklet.addModule(this.shell.pluginAssetUrl("@pi-in-go/pigrance", "mic.js"));
      const node = new AudioWorkletNode(context, "studio-mic", { numberOfOutputs: 0 });
      context.createMediaStreamSource(stream).connect(node);
      return { context, stream, node };
    })();
    this.mic.catch(() => (this.mic = undefined));
    return this.mic;
  }
  private rest() {
    clearTimeout(this.asleep);
    this.asleep = window.setTimeout(() => this.close(), 20_000);
  }
  close() {
    clearTimeout(this.asleep);
    this.finish?.();
    void this.mic
      ?.then(({ stream, context }) => {
        for (const track of stream.getTracks()) track.stop();
        return context.close();
      })
      .catch(() => {});
    this.mic = undefined;
  }

  // Listen until `stop`, or until a pause when nobody holds the key. Resolves to the words, "" for none.
  async listen(held: () => boolean) {
    if (this.state !== "idle") return "";
    this.hush();
    this.set("starting");
    try {
      const mic = await this.open();
      await mic.context.resume();
      const sound = await this.record(mic, held);
      this.rest();
      if (!sound) return "";
      this.set("thinking");
      return await this.hear(sound);
    } finally {
      this.set("idle");
    }
  }
  stop() {
    this.finish?.();
  }
  private set(state: Voice["state"]) {
    this.state = state;
    this.level = 0;
    this.changed();
  }
  private record({ node }: Mic, held: () => boolean) {
    this.chunks = [];
    let floor = 0.01,
      spoke = false,
      silence = 0,
      seconds = 0;
    const { promise, resolve } = Promise.withResolvers<Int16Array<ArrayBuffer> | undefined>();
    this.finish = () => {
      node.port.onmessage = null;
      this.finish = undefined;
      play("sent");
      // A tap without a word is no message.
      resolve(spoke || seconds > 1 ? pcm(this.chunks) : undefined);
    };
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      const length = data.length / RATE;
      let sum = 0;
      for (const v of data) sum += v * v;
      const loud = Math.sqrt(sum / data.length);
      // The room's own noise: quick to follow down, slow to follow up.
      floor += (loud - floor) * (loud < floor ? 0.3 : 0.01);
      const voice = loud > Math.max(0.012, floor * 2.6);
      this.level = Math.min(1, loud * 9);
      this.chunks.push(data);
      seconds += length;
      silence = voice ? 0 : silence + length;
      spoke ||= voice && seconds > 0.15;
      this.changed();
      if (seconds > LONGEST) this.finish?.();
      else if (!held() && (spoke ? silence > PAUSE : seconds > PATIENCE)) this.finish?.();
    };
    play("listen");
    this.set("listening");
    return promise;
  }
  private async hear(sound: Int16Array<ArrayBuffer>) {
    const body = new Blob([new Uint8Array(sound.buffer)]);
    if (!this.owner) {
      const { text } = await this.remote("hear", body).then((r) => r.json());
      return String(text);
    }
    const form = new FormData();
    form.append("file", body, "voice.pcm");
    const upload = await this.shell.fetchResponse("/api/attachments", { method: "POST", body: form });
    if (!upload.ok) throw new Error("The recording did not arrive.");
    const { path } = await upload.json();
    return String(JSON.parse(await this.command(`hear ${quote(path)}`)).text);
  }
  private async remote(what: string, body: BodyInit) {
    const res = await this.shell.fetchResponse(`/pigrance-voice/${what}`, { method: "POST", body });
    if (!res.ok) throw new Error("The studio did not hear that. Try again.");
    return res;
  }

  // Say something aloud, after what is being said. `began` runs when it is heard, or at once when voice is off.
  say(text: string, voice: string, began?: () => void) {
    const words = speakable(text);
    if (!this.aloud || !this.known?.ready || !words) return began?.();
    this.queue.push({ text: words, voice, began });
    if (this.queue.length === 1) void this.talk(this.turn);
  }
  private async talk(turn: number) {
    while (this.queue.length && turn === this.turn) {
      const { text, voice, began } = this.queue[0];
      try {
        const sound = await this.sound(text, voice);
        // Somebody began to talk while this was made.
        if (turn !== this.turn) return;
        began?.();
        await this.play(sound);
      } catch {
        began?.();
      }
      if (turn === this.turn) this.queue.shift();
    }
  }
  private async sound(text: string, voice: string) {
    const load = async () => {
      if (!this.owner) return this.remote("say", JSON.stringify({ text, voice }));
      const path = (await this.command(`say ${voice} ${quote(text)}`)).trim();
      const at = `cwd=${encodeURIComponent(this.folder())}&path=${encodeURIComponent(path)}`;
      return this.shell.fetchResponse(`/api/workspace/file/download?${at}`);
    };
    return audio().decodeAudioData(await (await load()).arrayBuffer());
  }
  private play(sound: AudioBuffer) {
    const { promise, resolve } = Promise.withResolvers<void>();
    const source = audio().createBufferSource();
    source.buffer = sound;
    source.connect(audio().destination);
    source.onended = () => resolve();
    this.speaking = source;
    source.start();
    return promise;
  }
  hush() {
    this.turn++;
    this.queue = [];
    this.speaking?.stop();
    this.speaking = undefined;
  }
}

function pcm(chunks: Float32Array[]) {
  const out = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) for (const v of chunk) out[at++] = Math.max(-1, Math.min(1, v)) * 0x7fff;
  return out;
}
// Code, tables and addresses are not for the ear. After speech-text.ts of pi-roam-voice (MIT, Mario Zechner).
export function speakable(text: string) {
  const plain = text
    .replace(/```[^]*?(```|$)/g, " ")
    .replace(/^\s*\|.*$/gm, " ")
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "a link")
    .replace(/[*_`#|~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 420) return plain;
  const end = plain.slice(0, 420).search(/[.!?][^.!?]*$/);
  return plain.slice(0, end > 80 ? end + 1 : 420);
}
const voices = ["F1", "M1", "F2", "M2", "F3", "M3", "F4", "M4", "M5"];
// The floor manager has one of its own.
export const MANAGER = "F5";
export function voiceOf(name: string) {
  let hash = 2166136261;
  for (const ch of name) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return voices[(hash >>> 3) % voices.length];
}
const bare = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
// The studio tells people to say these, so they never depend on what the floor manager makes of them. "Keep going" can
// name a game.
export const isStop = (text: string) =>
  /^(?:(?:ok|okay|please|hey|no)\s+)?(?:stop(?: it| stop| please)?|be quiet|quiet|shut up|cancel|never ?mind)$/.test(
    bare(text),
  );
export function goOn(text: string) {
  const words = /\b(?:keep (?:it )?going|go on|carry on|continue|resume)\b/;
  const said = bare(text);
  if (!words.test(said)) return;
  const game = said
    .replace(words, " ")
    .replace(/\b(?:ok|okay|please|hey|now|with|on)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { game };
}
