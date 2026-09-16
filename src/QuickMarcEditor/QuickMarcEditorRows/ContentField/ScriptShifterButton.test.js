import React from 'react';
import {
  act,
  render,
  screen,
  waitFor,
} from '@folio/jest-config-stripes/testing-library/react';
import userEvent from '@folio/jest-config-stripes/testing-library/user-event';

import '../../../../test/jest/__mock__';

import { useCallout } from '@folio/stripes/core';

import { ScriptShifterButton } from './ScriptShifterButton';
import {
  getScriptShifterLanguages,
  translateWithScriptShifter,
} from './ScriptShifter';

jest.mock('./ScriptShifter', () => ({
  DEFAULT_SCRIPT_SHIFTER_URL: 'https://bibframe.org/scriptshifter',
  getScriptShifterLanguages: jest.fn(),
  translateWithScriptShifter: jest.fn(),
}));

const LANGUAGES = {
  russian: {
    label: 'Russian',
    has_r2s: true,
    has_s2r: true,
  },
};

const sendCallout = jest.fn();

const renderButton = (props = {}) => render(
  <ScriptShifterButton
    fieldId="field-id"
    text="$a Polnoe sobranie"
    onTranslate={jest.fn()}
    {...props}
  />,
);

const openMenu = async () => {
  await act(async () => {
    await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.button' }));
  });
};

describe('Given ScriptShifterButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCallout.mockReturnValue({ sendCallout });
    getScriptShifterLanguages.mockResolvedValue(LANGUAGES);
    translateWithScriptShifter.mockImplementation((baseUrl, { text }) => Promise.resolve({
      output: `[${text}]`,
    }));
  });

  describe('when a linked 880 field can be created', () => {
    const buildLinked880 = () => ({
      setContent: jest.fn(),
      rollback: jest.fn(),
    });

    it('should write the transliteration to the 880 field for Roman to script', async () => {
      const linked880 = buildLinked880();
      const onTranslate = jest.fn();

      renderButton({
        onTranslate,
        onCreateLinked880: () => linked880,
      });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' }));
      });

      await waitFor(() => expect(linked880.setContent).toHaveBeenCalledWith('$a [Polnoe sobranie]'));
      expect(onTranslate).not.toHaveBeenCalled();
      expect(linked880.rollback).not.toHaveBeenCalled();
    });

    // The output always lands in the 880 - the regular field keeps the record's
    // primary script, whichever direction the cataloger transliterates in.
    it('should write the transliteration to the 880 field for script to Roman as well', async () => {
      const linked880 = buildLinked880();
      const onTranslate = jest.fn();

      renderButton({
        text: '$a Полное собрание',
        onTranslate,
        onCreateLinked880: () => linked880,
      });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.scriptToRoman' }));
      });

      await waitFor(() => expect(linked880.setContent).toHaveBeenCalledWith('$a [Полное собрание]'));
      expect(onTranslate).not.toHaveBeenCalled();
    });

    it('should not send the linking subfield to ScriptShifter', async () => {
      const linked880 = buildLinked880();

      renderButton({
        text: '$6 880-01 $a Polnoe sobranie $b sochinenii',
        onCreateLinked880: () => linked880,
      });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' }));
      });

      await waitFor(() => expect(linked880.setContent).toHaveBeenCalledWith('$a [Polnoe sobranie] $b [sochinenii]'));

      const translatedTexts = translateWithScriptShifter.mock.calls.map(([, options]) => options.text);

      expect(translatedTexts).toEqual(['Polnoe sobranie', 'sochinenii']);
    });

    it('should not transliterate control subfield values', async () => {
      const linked880 = buildLinked880();

      renderButton({
        text: '$a Polnoe sobranie $0 n12345 $5 DLC',
        onCreateLinked880: () => linked880,
      });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' }));
      });

      await waitFor(() => expect(linked880.setContent).toHaveBeenCalledWith('$a [Polnoe sobranie] $0 n12345 $5 DLC'));

      const translatedTexts = translateWithScriptShifter.mock.calls.map(([, options]) => options.text);

      expect(translatedTexts).toEqual(['Polnoe sobranie']);
    });

    it('should roll back and show an error when the request fails', async () => {
      const linked880 = buildLinked880();

      translateWithScriptShifter.mockRejectedValue(new Error('failed'));

      renderButton({ onCreateLinked880: () => linked880 });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' }));
      });

      await waitFor(() => expect(linked880.rollback).toHaveBeenCalled());
      expect(linked880.setContent).not.toHaveBeenCalled();
      expect(sendCallout).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    });
  });

  describe('when the occurrence number range is exhausted', () => {
    it('should show an error and not transliterate', async () => {
      renderButton({ onCreateLinked880: () => ({ error: 'occurrenceLimit' }) });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' }));
      });

      expect(translateWithScriptShifter).not.toHaveBeenCalled();
      expect(sendCallout).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    });
  });

  describe('when a linked 880 field cannot be created', () => {
    it('should overwrite the field content instead', async () => {
      const onTranslate = jest.fn();

      renderButton({
        onTranslate,
        onCreateLinked880: () => null,
      });
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' }));
      });

      await waitFor(() => expect(onTranslate).toHaveBeenCalledWith('$a [Polnoe sobranie]'));
    });
  });

  describe('when a language supports only one direction', () => {
    it('should offer only the direction it supports', async () => {
      getScriptShifterLanguages.mockResolvedValue({
        hebrew: {
          label: 'Hebrew',
          has_r2s: false,
          has_s2r: true,
        },
      });

      renderButton();
      await openMenu();

      await waitFor(() => expect(screen.getByText('Hebrew')).toBeInTheDocument());

      expect(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.scriptToRoman' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'ui-quick-marc.record.scriptShifter.romanToScript' })).not.toBeInTheDocument();
    });
  });

  describe('when the field has no content', () => {
    it('should disable the button', async () => {
      renderButton({ text: '   ' });

      expect(screen.getByRole('button', { name: 'ui-quick-marc.record.scriptShifter.button' })).toBeDisabled();
    });
  });
});
