import React from 'react';
import {
  act,
  render,
  screen,
  waitFor,
} from '@folio/jest-config-stripes/testing-library/react';
import userEvent from '@folio/jest-config-stripes/testing-library/user-event';
import { Form } from 'react-final-form';
import arrayMutators from 'final-form-arrays';

import '@folio/stripes-acq-components/test/jest/__mock__';

import QuickMarcEditorRows from './QuickMarcEditorRows';
import {
  addNewRecord,
  deleteRecordByIndex,
  hydrateMarcRecord,
  updateRecordAtIndex,
} from '../utils';
import { QUICK_MARC_ACTIONS } from '../constants';
import { MARC_TYPES } from '../../common/constants';
import {
  getScriptShifterLanguages,
  translateWithScriptShifter,
} from './ContentField/ScriptShifter';

import Harness from '../../../test/jest/helpers/harness';

jest.mock('./ContentField/ScriptShifter', () => ({
  DEFAULT_SCRIPT_SHIFTER_URL: 'https://bibframe.org/scriptshifter',
  getScriptShifterLanguages: jest.fn(),
  translateWithScriptShifter: jest.fn(),
}));

jest.mock('./LinkButton', () => ({
  LinkButton: jest.fn().mockReturnValue('Link button'),
}));

jest.mock('../../hooks', () => ({
  ...jest.requireActual('../../hooks'),
  useAuthorityLinking: jest.fn().mockReturnValue({
    linkAuthority: jest.fn(),
    unlinkAuthority: jest.fn(),
    linkableBibFields: [],
    autoLinkableBibFields: [],
  }),
}));

jest.mock('@folio/stripes-marc-components', () => ({
  ...jest.requireActual('@folio/stripes-marc-components'),
  useAuthorityLinkingRules: jest.fn().mockReturnValue({
    linkingRules: [],
    isLoading: false,
  }),
}));

const LANGUAGES = {
  russian: {
    label: 'Russian',
    has_r2s: true,
    has_s2r: true,
  },
};

const buildRecords = () => ([
  {
    id: 'leader-id',
    tag: 'LDR',
    content: {},
  },
  {
    id: '001-id',
    tag: '001',
    content: 'in00000000001',
  },
  {
    id: '100-id',
    tag: '100',
    content: '$a Tolstoy, Leo',
    indicators: ['1', '\\'],
  },
  {
    id: '245-id',
    tag: '245',
    content: '$a Polnoe sobranie',
    indicators: ['1', '0'],
  },
  {
    id: '999-id',
    tag: '999',
    content: '$s 1 $i 2',
    indicators: ['f', 'f'],
  },
]);

// The mutators the editor form really uses, so that clicking through the component
// exercises the same form state transitions as the running app.
const buildMutators = () => ({
  ...arrayMutators,
  addRecord: ([{ index }], state, tools) => {
    tools.changeValue(state, 'records', () => addNewRecord(index, state));
  },
  updateRecord: ([{ index, field }], state, tools) => {
    tools.changeValue(state, 'records', () => updateRecordAtIndex(index, field, state));
  },
  deleteRecord: ([{ index }], state, tools) => {
    tools.changeValue(state, 'records', () => deleteRecordByIndex(index, state));
  },
  markRecordDeleted: jest.fn(),
  markRecordLinked: jest.fn(),
  markRecordUnlinked: jest.fn(),
  markRecordsLinked: jest.fn(),
  moveRecord: jest.fn(),
  restoreRecord: jest.fn(),
});

const renderRows = (records = buildRecords()) => {
  const state = { records };

  render(
    <Harness>
      <Form
        onSubmit={jest.fn()}
        mutators={buildMutators()}
        initialValues={{ records }}
        subscription={{ values: true }}
        render={({ form, values }) => {
          state.records = values.records;

          return (
            <QuickMarcEditorRows
              fields={values.records}
              name="records"
              type="a"
              subtype="m"
              action={QUICK_MARC_ACTIONS.EDIT}
              marcType={MARC_TYPES.BIB}
              marcSpec={{}}
              fixedFieldSpec={{}}
              mutators={form.mutators}
              isLoadingLinkSuggestions={false}
              onInputFocus={jest.fn()}
            />
          );
        }}
      />
    </Harness>,
  );

  return state;
};

const transliterate = async (fieldId, direction = 'romanToScript') => {
  await act(async () => {
    await userEvent.click(screen.getAllByTestId(`script-shifter-button-${fieldId}`)[0]);
  });

  await act(async () => {
    await userEvent.click(screen.getByRole('button', {
      name: `ui-quick-marc.record.scriptShifter.${direction}`,
    }));
  });
};

describe('Given QuickMarcEditorRows ScriptShifter 880 linking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getScriptShifterLanguages.mockResolvedValue(LANGUAGES);
    translateWithScriptShifter.mockImplementation((baseUrl, { text }) => Promise.resolve({
      output: `[${text}]`,
    }));
  });

  it('should link the source field to a new 880 field directly below it', async () => {
    const state = renderRows();

    await transliterate('245-id');

    await waitFor(() => {
      expect(state.records[3].content).toBe('$6 880-01 $a Polnoe sobranie');
    });

    expect(state.records[4]).toMatchObject({
      tag: '880',
      indicators: ['1', '0'],
      content: '$6 245-01 $a [Polnoe sobranie]',
      _isAdded: true,
    });
    // 999 ff stays last
    expect(state.records[5].tag).toBe('999');
  });

  it('should not carry the source row id or link details onto the 880 field', async () => {
    const state = renderRows();

    await transliterate('245-id');

    await waitFor(() => expect(state.records[4].tag).toBe('880'));

    expect(state.records[4].id).not.toBe('245-id');
    expect(state.records[4].linkDetails).toBeUndefined();
    expect(state.records[4]._isLinked).toBeFalsy();
  });

  it('should allocate the next occurrence number for another field', async () => {
    const state = renderRows();

    await transliterate('245-id');
    await waitFor(() => expect(state.records[4].tag).toBe('880'));

    await transliterate('100-id');

    await waitFor(() => expect(state.records[2].content).toBe('$6 880-02 $a Tolstoy, Leo'));
    expect(state.records[3]).toMatchObject({
      tag: '880',
      content: '$6 100-02 $a [Tolstoy, Leo]',
    });
  });

  // "A regular (non-880) field may be linked to one or more 880 fields that all
  // contain different script representations of the same data."
  it('should reuse the occurrence number when the field is already linked', async () => {
    const state = renderRows();

    await transliterate('245-id');
    await waitFor(() => expect(state.records[4].tag).toBe('880'));

    await transliterate('245-id', 'scriptToRoman');

    await waitFor(() => expect(state.records.filter(({ tag }) => tag === '880')).toHaveLength(2));

    expect(state.records[3].content).toBe('$6 880-01 $a Polnoe sobranie');
    expect(state.records[4].content).toBe('$6 245-01 $a [Polnoe sobranie]');
    expect(state.records[5].content).toBe('$6 245-01 $a [Polnoe sobranie]');
    expect(state.records[6].tag).toBe('999');
  });

  it('should insert the 880 below a source field that is already followed by an 880', async () => {
    const records = buildRecords();

    records.splice(4, 0, {
      id: 'existing-880-id',
      tag: '880',
      content: '$6 245-05 $a Что-то',
      indicators: ['1', '0'],
    });

    const state = renderRows(records);

    await transliterate('100-id');

    await waitFor(() => expect(state.records[3].tag).toBe('880'));

    expect(state.records[3].content).toBe('$6 100-06 $a [Tolstoy, Leo]');
    expect(state.records[2].content).toBe('$6 880-06 $a Tolstoy, Leo');
    expect(state.records[5].id).toBe('existing-880-id');
  });

  describe('when the transliteration request fails', () => {
    beforeEach(() => {
      translateWithScriptShifter.mockRejectedValue(new Error('failed'));
    });

    it('should remove the 880 field and the linking subfield it added', async () => {
      const state = renderRows();

      await transliterate('245-id');

      await waitFor(() => expect(state.records).toHaveLength(5));

      expect(state.records[3].content).toBe('$a Polnoe sobranie');
      expect(state.records.some(({ tag }) => tag === '880')).toBe(false);
    });

    it('should keep a linking subfield that an earlier transliteration added', async () => {
      const records = buildRecords();

      records[3].content = '$6 880-01 $a Polnoe sobranie';
      records.splice(4, 0, {
        id: 'existing-880-id',
        tag: '880',
        content: '$6 245-01 $a Полное собрание',
        indicators: ['1', '0'],
      });

      const state = renderRows(records);

      await transliterate('245-id');

      await waitFor(() => expect(state.records).toHaveLength(6));

      expect(state.records[3].content).toBe('$6 880-01 $a Polnoe sobranie');
      expect(state.records[4].id).toBe('existing-880-id');
    });
  });

  describe('when the occurrence number range is exhausted', () => {
    it('should not create an 880 field', async () => {
      const records = buildRecords();

      records[2].content = '$6 880-99 $a Tolstoy, Leo';

      const state = renderRows(records);

      await transliterate('245-id');

      expect(translateWithScriptShifter).not.toHaveBeenCalled();
      expect(state.records).toHaveLength(5);
      expect(state.records[3].content).toBe('$a Polnoe sobranie');
    });
  });

  it('should keep the linked fields when the record is prepared for saving', async () => {
    const state = renderRows();

    await transliterate('245-id');

    await waitFor(() => expect(state.records[4].tag).toBe('880'));

    const { fields } = hydrateMarcRecord({ records: state.records });

    expect(fields).toEqual(expect.arrayContaining([
      expect.objectContaining({
        tag: '245',
        content: '$6 880-01 $a Polnoe sobranie',
        indicators: ['1', '0'],
      }),
      expect.objectContaining({
        tag: '880',
        content: '$6 245-01 $a [Polnoe sobranie]',
        indicators: ['1', '0'],
      }),
    ]));
    expect(fields[fields.length - 1].tag).toBe('999');
  });

  describe('button eligibility', () => {
    it('should not render the button for ineligible tags', () => {
      const records = buildRecords();

      records.push({
        id: '880-id',
        tag: '880',
        content: '$6 245-01 $a Полное собрание',
        indicators: ['1', '0'],
      });

      renderRows(records);

      expect(screen.getAllByTestId('script-shifter-button-245-id')[0]).toBeInTheDocument();
      expect(screen.queryAllByTestId('script-shifter-button-100-id')).not.toHaveLength(0);
      expect(screen.queryAllByTestId('script-shifter-button-880-id')).toHaveLength(0);
      expect(screen.queryAllByTestId('script-shifter-button-001-id')).toHaveLength(0);
      expect(screen.queryAllByTestId('script-shifter-button-999-id')).toHaveLength(0);
      expect(screen.queryAllByTestId('script-shifter-button-leader-id')).toHaveLength(0);
    });
  });
});
