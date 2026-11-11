// CSS no alcanza a cubrir el `behavior` explícito de scrollIntoView, así que
// los deslices del chat, el tour y el panel del árbitro preguntan aquí.
export function smoothBehavior() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
