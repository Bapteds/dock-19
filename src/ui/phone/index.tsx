/**
 * Téléphone à l'écran. Propriétaire : dev-telephone. Monté par `ui/index.tsx` si `PHONE_OPEN`, hors bilan.
 * Vague 1 : rien ne s'affiche, seule la place se libère. Rangé, il ne rend rien et ne calcule rien.
 */
import { useLayoutEffect } from 'preact/hooks';
import { isPhoneOut } from '../../core/phone';
import { useGame } from '../store';
import './phone.css';

export function Phone() {
  const out = isPhoneOut(useGame((s) => String(s.phone.out)));
  useLayoutEffect(() => {
    if (!out) return;
    document.documentElement.dataset.telephone = '1';
    return () => { delete document.documentElement.dataset.telephone; };
  }, [out]);
  return null;
}
