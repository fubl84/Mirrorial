export const focusOn = (title) => {
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
};

// What was pressed can go away with what it did, for example a copy that is deleted. Then the focus goes to the title of its
// card, or to the one of the page when the card is gone too.
export const keepFocus = (cardId) => requestAnimationFrame(() => {
  if (document.activeElement === document.body) focusOn(document.getElementById(cardId)?.querySelector('h2') ?? document.querySelector('h1'));
});
