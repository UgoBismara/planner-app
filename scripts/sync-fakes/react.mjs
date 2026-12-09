// Faux React : assez pour appeler le hook hors d'un rendu
export function useState(init) {
  let value = typeof init === 'function' ? init() : init;
  return [value, (x) => (value = typeof x === 'function' ? x(value) : x)];
}
export const useRef = (current) => ({ current });
export const useEffect = (fn) => {
  fn();
};
