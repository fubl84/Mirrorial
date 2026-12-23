{{flutter_js}}
{{flutter_build_config}}

// The page copies a part out of the picture and shows it under the finger that moves it. Safari, and with it every browser on an
// iPhone or iPad, forgets what is drawn unless it is asked to keep it. That costs the memory of one more picture, 2 MB on a phone.
const { getContext } = HTMLCanvasElement.prototype;
HTMLCanvasElement.prototype.getContext = function getKeptContext(kind, options) {
  return getContext.call(this, kind, kind.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options);
};

// The picture is only looked at. Flutter takes the focus when it starts, and somebody who types on the page around it would lose it.
HTMLElement.prototype.focus = () => {};

// For a letter that none of its fonts has, an emoji for example, Flutter loads another font from Google, and it has no switch
// for that. An address that holds nothing keeps it here, and is not tried again. The letter stays a small box.
_flutter.loader.load({ config: { fontFallbackBaseUrl: 'data:,' } });
