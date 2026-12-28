// What can go wrong with an update. The page has the words for each code:
//   network damaged not_signed no_room no_offer trial_failed backend_failed display_failed cut_off not_set_up busy failed
// Only the question for the newest version knows `unreadable`. The message is for the log.
class UpdateError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = 'UpdateError';
    this.code = code;
  }
}

const codeOf = (error) => {
  if (error instanceof UpdateError) return error.code;
  return ['ENOSPC', 'EDQUOT'].includes(error?.code) || /No space left/.test(error?.stderr) ? 'no_room' : 'failed';
};

module.exports = { UpdateError, codeOf };
