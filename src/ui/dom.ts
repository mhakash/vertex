type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string; title?: string; attrs?: Record<string, string> } = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  if (props.title) el.title = props.title;
  if (props.attrs) for (const [k, v] of Object.entries(props.attrs)) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

/** Show an element with a fade-in the first time it becomes visible. */
export function reveal(el: HTMLElement, visible: boolean): void {
  if (visible && el.hidden) {
    el.hidden = false;
    el.classList.add('reveal-in');
  } else if (!visible && !el.hidden) {
    el.hidden = true;
  }
}

/** Only touch the DOM when the text actually changes. */
export function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
