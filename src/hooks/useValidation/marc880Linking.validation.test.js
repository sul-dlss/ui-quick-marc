import { renderHook } from '@folio/jest-config-stripes/testing-library/react';

import Harness from '../../../test/jest/helpers/harness';
import { useValidation } from './useValidation';
import { QUICK_MARC_ACTIONS } from '../../QuickMarcEditor/constants';
import { MARC_TYPES } from '../../common/constants';
import fixedFieldSpecBib from '../../../test/mocks/fixedFieldSpecBib';
import { bibLeaderString } from '../../../test/jest/fixtures/leaders';

const mockValidate = jest.fn().mockResolvedValue({ issues: [] });

jest.mock('../../queries', () => ({
  useValidate: jest.fn(() => ({
    validate: mockValidate,
  })),
  useLccnDuplicateConfig: jest.fn().mockReturnValue({
    duplicateLccnCheckingEnabled: false,
  }),
}));

const quickMarcContext = {
  validationErrorsRef: { current: {} },
  setValidationErrors: jest.fn(),
};

const wrapper = props => (
  <Harness
    quickMarcContext={quickMarcContext}
    {...props}
  />
);

// The record as loaded for editing: no linking subfields and no 880 fields yet.
const initialRecords = [
  {
    id: 'leader-id',
    content: bibLeaderString,
    tag: 'LDR',
  },
  {
    id: '008-id',
    tag: '008',
    content: { Desc: 'i' },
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
];

// 100 is linkable, so a $6 on it also exercises the $9 and controlled subfield rules.
const marcContext = {
  initialValues: {
    leader: bibLeaderString,
    records: initialRecords,
  },
  marcType: MARC_TYPES.BIB,
  action: QUICK_MARC_ACTIONS.EDIT,
  linksCount: 0,
  naturalId: null,
  linkableBibFields: ['100', '600'],
  linkingRules: [{
    id: 1,
    bibField: '100',
    authorityField: '100',
    authoritySubfields: ['a', 'b', 'c', 'd', 'j', 'q'],
  }],
  fixedFieldSpec: fixedFieldSpecBib,
};

const buildLinkedRecords = () => ([
  {
    id: 'leader-id',
    content: bibLeaderString,
    tag: 'LDR',
  },
  {
    id: '008-id',
    tag: '008',
    content: { Desc: 'i' },
  },
  {
    id: '100-id',
    tag: '100',
    content: '$6 880-02 $a Tolstoy, Leo',
    indicators: ['1', '\\'],
  },
  {
    id: '880-100-id',
    tag: '880',
    content: '$6 100-02 $a Толстой, Лев',
    indicators: ['1', '\\'],
  },
  {
    id: '245-id',
    tag: '245',
    content: '$6 880-01 $a Polnoe sobranie',
    indicators: ['1', '0'],
  },
  {
    id: '880-245-id',
    tag: '880',
    content: '$6 245-01 $a Полное собрание',
    indicators: ['1', '0'],
  },
]);

describe('Given a record with ScriptShifter 880 linking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should not report validation errors for the linked fields or the 880 fields', async () => {
    const { result } = renderHook(() => useValidation(marcContext), { wrapper });

    const validationErrors = await result.current.validate(buildLinkedRecords());

    expect(validationErrors).toEqual({});
  });

  it('should send the linked fields to the validation endpoint unchanged', async () => {
    const { result } = renderHook(() => useValidation(marcContext), { wrapper });

    await result.current.validate(buildLinkedRecords());

    expect(mockValidate).toHaveBeenCalledWith({
      body: expect.objectContaining({
        fields: expect.arrayContaining([
          expect.objectContaining({ tag: '245', content: '$6 880-01 $a Polnoe sobranie' }),
          expect.objectContaining({ tag: '880', content: '$6 245-01 $a Полное собрание', indicators: ['1', '0'] }),
        ]),
      }),
    });
  });
});
