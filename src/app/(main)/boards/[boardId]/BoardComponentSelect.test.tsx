import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { MultiSelectConfigField } from './BoardComponentSelect';

const multiSelect = vi.hoisted(() => ({ props: undefined as any }));

vi.mock('@/components/common/MultiSelect', () => ({
  MultiSelect: (props: any) => {
    multiSelect.props = props;

    return <div>{props.children}</div>;
  },
  MultiSelectItem: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const options = [
  { label: 'Visitors', value: 'visitors' },
  { label: 'Visits', value: 'visits' },
  { label: 'Views', value: 'pageviews' },
];

describe('MultiSelectConfigField', () => {
  test('shows every option chosen when nothing is stored', () => {
    render(<MultiSelectConfigField options={options} onChange={() => {}} />);

    expect(multiSelect.props.value).toEqual(['visitors', 'visits', 'pageviews']);
  });

  test('shows the stored choice', () => {
    render(<MultiSelectConfigField options={options} value={['visits']} onChange={() => {}} />);

    expect(multiSelect.props.value).toEqual(['visits']);
    expect(multiSelect.props.renderValue(['visits', 'bounceRate'])).toBe('Visits');
  });

  test('stores a choice in option order, and nothing for all of them', () => {
    const onChange = vi.fn();

    render(<MultiSelectConfigField options={options} onChange={onChange} />);

    multiSelect.props.onChange(['pageviews', 'visitors']);
    expect(onChange).toHaveBeenLastCalledWith(['visitors', 'pageviews']);

    multiSelect.props.onChange(['pageviews', 'visits', 'visitors']);
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
