import { API_URL } from "./api";

/**
 * Avisa al backend que se abrió una página, para el mapa de visitantes.
 * No manda nada si el navegador pide no ser rastreado, y nunca rompe la página
 * si falla. `keepalive` deja terminar la petición aunque el usuario se vaya.
 */
export function trackVisit(path: string = window.location.pathname) {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl || nav.doNotTrack === "1") return;

  fetch(`${API_URL}/visits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: path.slice(0, 256) }),
    keepalive: true,
  }).catch(() => {});
}
