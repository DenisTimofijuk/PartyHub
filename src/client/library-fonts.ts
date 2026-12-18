export const libraryDisplayFont = '900 1rem Nunito';
export const librarySignFont = '400 1rem Kalam';

// Reveal with whichever local fonts arrived in time. Later arrivals cannot replace a visible fallback.
export async function loadLibraryFonts(...fonts: string[]) {
  const ready = fonts.map(() => false);
  let timer: number | undefined;
  const deadline = new Promise<void>(resolve => { timer = window.setTimeout(resolve, 1500); });
  await Promise.race([deadline, Promise.all(fonts.map(async (font, index) => {
    try { ready[index] = (await document.fonts.load(font)).length > 0; } catch { /* Use the fallback. */ }
  }))]);
  window.clearTimeout(timer);
  return ready.slice();
}
