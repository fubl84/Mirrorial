import { Component } from 'react';
import { settings, useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Card } from '../ui/Card.jsx';
import { Page } from '../ui/Page.jsx';

const isOther = (before, now) => before.some((each, index) => each !== now[index]);

// A fault in what stands in it stays in it, and `instead` is shown in its place.
//   again  a list: when something in it is another one, it is tried again
class Catch extends Component {
  state = { hasFailed: false, again: this.props.again };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  static getDerivedStateFromProps({ again }, state) {
    return isOther(state.again, again) ? { hasFailed: false, again } : null;
  }

  render() {
    return this.state.hasFailed ? this.props.instead : this.props.children;
  }
}

// One page. The menu and the bar for saving stay, so nobody loses what is not saved, and Discard or Undo can take back what the
// page cannot show.
export const PageGuard = ({ address, children }) => {
  const { shell } = useTexts();
  const { draft } = useSettings();
  return (
    <Catch
      again={[address, draft]}
      instead={(
        <Page address={address} title={shell.broken.page}>
          <Card>
            <p className="text-soft">{shell.broken.pageText}</p>
            <div className="mt-3"><Button onClick={() => window.location.reload()}>{shell.broken.reload}</Button></div>
          </Card>
        </Page>
      )}
    >
      {children}
    </Catch>
  );
};

// Everything. Nothing around it is left, so it says itself how to go on.
export const AppGuard = ({ children }) => {
  const { shell } = useTexts();
  const { changes } = useSettings();
  const discard = () => {
    settings.discard();
    window.location.reload();
  };
  return (
    <Catch
      again={[]}
      instead={(
        <main className="grid min-h-dvh place-items-center p-6 text-center">
          <div className="grid max-w-[460px] justify-items-center gap-4">
            <h1 className="text-heading font-bold">{shell.broken.page}</h1>
            <p className="text-soft">{shell.broken.allText}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button kind="main" onClick={() => window.location.reload()}>{shell.broken.reload}</Button>
              {changes.length > 0 && <Button onClick={discard}>{shell.broken.discard}</Button>}
            </div>
          </div>
        </main>
      )}
    >
      {children}
    </Catch>
  );
};
