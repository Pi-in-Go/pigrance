export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}
export function field(title: string, control: HTMLElement) {
  const label = el("label", "", title);
  label.append(control);
  return label;
}
