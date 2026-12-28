/** Une erreur dans un bloc de l'écran ne doit jamais emporter les autres : la carte peut tomber, la touche « Agir » reste. */
import { Component, type ComponentChildren } from 'preact';

const told = new Set<string>();
/** Écrite une seule fois par bloc et par cause : à dix images par seconde, elle noierait la console. */
export function fault(where: string, error: unknown): void {
  const key = `${where} ${error instanceof Error ? error.message : String(error)}`;
  if (told.has(key)) return;
  told.add(key);
  console.error(`Interface, bloc « ${where} » en panne, le reste continue`, error);
}
/** Un travail de l'image. S'il échoue, les suivants se font quand même. */
export function guard(where: string, work: () => void): void {
  try { work(); } catch (error) { fault(where, error); }
}

/** Millisecondes avant de redessiner un bloc en panne : ce qui le gênait a pu passer. */
const RETRY = 2000;
/** Un grand bloc de l'écran. En panne, il disparaît seul, puis réessaie. */
export class Safe extends Component<{ name: string; children: ComponentChildren }, { down: boolean }> {
  state = { down: false };
  private timer = 0;
  componentDidCatch(error: unknown): void {
    fault(this.props.name, error);
    this.setState({ down: true });
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.setState({ down: false }), RETRY);
  }
  componentWillUnmount(): void { clearTimeout(this.timer); }
  render() { return this.state.down ? null : this.props.children; }
}
