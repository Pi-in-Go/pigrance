// One JSON object from stdin. Not every agent's shell closes the input after a heredoc: stop when the object is
// complete or nothing more comes.
export async function read() {
  let text = "";
  const quiet = setTimeout(() => process.stdin.destroy(), 5000);
  try {
    for await (const part of process.stdin.setEncoding("utf8")) {
      text += part;
      quiet.refresh();
      try {
        return JSON.parse(text);
      } catch {
        // There is more to come.
      }
    }
  } catch {
    // Closed by the timer.
  } finally {
    clearTimeout(quiet);
  }
  return JSON.parse(text);
}
