// A page with nothing but the live picture. The test calls window.show(props) and reads window.rects.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import LiveMirror from '../../src/mirror/LiveMirror';
import '../../src/index.css';

const root = createRoot(document.getElementById('root'));

window.rects = [];
// At once, or a test on a slow computer looks before anything is there.
window.show = (props) => flushSync(() => root.render(props && (
  <div style={{ width: 360 }}>
    <LiveMirror {...props} onRects={(rects) => window.rects.push(rects)}>
      {props.layer && <div id="layer" className="h-full w-full" />}
    </LiveMirror>
  </div>
)));
