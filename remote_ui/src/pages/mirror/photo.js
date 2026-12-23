// A copy of a part as the live picture shows it now, for the part under the finger. The picture is a frame of the same mirror, so
// the page can read what its canvas shows.

const canvasesIn = (root) => [...root.querySelectorAll('*')].flatMap((element) => [
  ...(element.localName === 'canvas' && element.width > 1 ? [element] : []),
  ...(element.shadowRoot ? canvasesIn(element.shadowRoot) : []),
]);
const isEmpty = (context, { width, height }) => context.getImageData(0, 0, width, height).data.every((value) => value === 0);

//   rect  { x, y, w, h } in points of the mirror, `size` { width } of it
// -> a canvas, or null when there is no picture or the browser does not give it
export const photoOf = (frame, rect, size) => {
  try {
    const canvases = canvasesIn(frame.contentDocument);
    const scale = canvases[0].width / size.width;
    const copy = Object.assign(document.createElement('canvas'), { width: Math.round(rect.w * scale), height: Math.round(rect.h * scale) });
    const context = copy.getContext('2d');
    canvases.forEach((canvas) => context.drawImage(canvas, -rect.x * scale, -rect.y * scale));
    return isEmpty(context, copy) ? null : copy;
  } catch {
    return null;
  }
};
