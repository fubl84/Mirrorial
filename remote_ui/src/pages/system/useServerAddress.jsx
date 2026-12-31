import { useState } from 'react';
import { chooseServer } from '../../app/outside.js';
import { problemOf } from '../../app/problem.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { TextField } from '../../ui/fields.jsx';
import { AS_TYPED, serverNameIn } from './serverName.js';

// The field for the address with the word, and what is wrong with it.
//   needsWord  the mirror does not know the word of this server yet
//   onTaken    the mirror has the address now
//   -> { isBusy, submit, field }
export const useServerAddress = ({ needsWord, help, onTaken }) => {
  const { system: { outside: texts }, shell } = useTexts();
  const [address, setAddress] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    const say = (words) => {
      setProblem(words);
      announce(words);
    };
    const isMissing = (!address.trim() && shell.codes.missing) || (needsWord && !address.includes('#') && serverNameIn(address) && !/^http:/i.test(address.trim()) && texts.own.noWord);
    if (isMissing) {
      say(isMissing);
      event.currentTarget.querySelector('input').focus();
      return;
    }
    setIsBusy(true);
    setProblem('');
    try {
      await chooseServer(address);
      onTaken();
    } catch (error) {
      say(problemOf(error, texts.codes));
    }
    setIsBusy(false);
  };
  const field = (
    <TextField
      {...AS_TYPED}
      label={texts.address}
      help={help}
      error={problem}
      value={address}
      onChange={(next) => {
        setAddress(next);
        setProblem('');
      }}
      placeholder={texts.addressExample}
    />
  );
  return { isBusy, submit, field };
};
