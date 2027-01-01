// Hands the sound of the microphone to the page, 20 times a second.
registerProcessor(
  "studio-mic",
  class extends AudioWorkletProcessor {
    chunk = new Float32Array(Math.round(sampleRate / 20));
    filled = 0;
    process([[sound]]) {
      for (const value of sound ?? []) {
        this.chunk[this.filled++] = value;
        if (this.filled < this.chunk.length) continue;
        this.port.postMessage(this.chunk.slice());
        this.filled = 0;
      }
      return true;
    }
  },
);
