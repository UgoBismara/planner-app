// Remplace Firestore, la config Firebase et React par des faux en mémoire, pour faire
// tourner le vrai hook de synchro sous Node, sans réseau
const here = new URL('./', import.meta.url);
export async function resolve(specifier, context, next) {
  if (specifier === 'firebase/firestore') return { url: new URL('firestore.mjs', here).href, shortCircuit: true };
  if (specifier === 'react') return { url: new URL('react.mjs', here).href, shortCircuit: true };
  if (specifier === '../firebase' && context.parentURL?.includes('/hooks/'))
    return { url: new URL('firebase.mjs', here).href, shortCircuit: true };
  // Imports sans extension, comme Vite les accepte
  if (specifier.startsWith('.') && !/\.[cm]?js$/.test(specifier)) {
    try {
      return await next(`${specifier}.js`, context);
    } catch {
      // on laisse Node résoudre tel quel
    }
  }
  return next(specifier, context);
}
