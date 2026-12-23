// A page with nothing but the live picture. The test calls window.show(props) and reads window.rects.
import { createRoot } from 'react-dom/client';
import LiveMirror from '../../src/mirror/LiveMirror';
import '../../src/index.css';

const root = createRoot(document.getElementById('root'));

window.rects = [];
window.show = (props) => root.render(props && (
  <div style={{ width: 360 }}>
    <LiveMirror {...props} onRects={(rects) => window.rects.push(rects)}>
      {props.layer && <div id="layer" className="h-full w-full" />}
    </LiveMirror>
  </div>
));
