import { DATA_TYPE, FILTER_COLUMNS, OPERATORS } from '@/lib/constants';
import type {
  EventPropertyFilter,
  Filter,
  Operator,
  QueryFilters,
  QueryOptions,
  SessionPropertyFilter,
} from '@/lib/types';

const VALID_OPERATORS: Operator[] = Object.values(OPERATORS);
const VALID_EVENT_DATA_TYPES = Object.values(DATA_TYPE);
const EVENT_PROPERTY_FILTER_PARAM = /^epf\d+$/;
const SESSION_PROPERTY_FILTER_PARAM = /^spf\d+$/;

function isValidEventDataType(value: number): value is (typeof VALID_EVENT_DATA_TYPES)[number] {
  return VALID_EVENT_DATA_TYPES.includes(value as (typeof VALID_EVENT_DATA_TYPES)[number]);
}

function resolveOperator(value?: string): Operator | undefined {
  if (!value) {
    return undefined;
  }

  return VALID_OPERATORS.find(operator => operator === value);
}

export function parseFilterValue(param: any) {
  if (typeof param === 'string') {
    const operatorValues = Object.values(OPERATORS).join('|');

    const regex = new RegExp(`^(${operatorValues})\\.(.*)$`);

    const [, operator, value] = param.match(regex) || [];

    const resolvedOperator = resolveOperator(operator) ?? OPERATORS.equals;
    const resolvedValue = value ?? param;

    if (resolvedOperator === OPERATORS.equals || resolvedOperator === OPERATORS.notEquals) {
      return { operator: resolvedOperator, value: resolvedValue.split(',') };
    }

    return { operator: resolvedOperator, value: resolvedValue };
  }

  if (Array.isArray(param)) {
    return { operator: OPERATORS.equals, value: param };
  }

  return { operator: OPERATORS.equals, value: [param] };
}

export function isEqualsOperator(operator: any) {
  return [OPERATORS.equals, OPERATORS.notEquals].includes(operator);
}

export function filtersObjectToArray(filters: QueryFilters, options: QueryOptions = {}): Filter[] {
  if (!filters) {
    return [];
  }

  return Object.keys(filters).reduce((arr, key) => {
    const filter = filters[key];

    if (filter === undefined || filter === null) {
      return arr;
    }

    const baseName = key.replace(/\d+$/, '');
    const paramName = key !== baseName ? key : undefined;

    // Object filters come from request bodies. Only operator and value are taken from the
    // client; everything else is derived server-side because it ends up in SQL text.
    if (filter?.name && filter?.value !== undefined) {
      return arr.concat({
        name: baseName,
        paramName,
        column: options?.columns?.[baseName] ?? FILTER_COLUMNS[baseName],
        operator: filter.operator,
        value: filter.value,
        prefix: options?.prefix,
      });
    }

    const { operator, value } = parseFilterValue(filter);

    return arr.concat({
      name: baseName,
      paramName,
      column: options?.columns?.[baseName] ?? FILTER_COLUMNS[baseName],
      operator,
      value,
      prefix: options?.prefix,
    });
  }, []);
}

export function filtersArrayToObject(filters: Filter[] | null | undefined) {
  const nameCounts: Record<string, number> = {};
  return (filters ?? []).reduce((obj, filter: Filter) => {
    const { name, operator, value } = filter;
    const count = nameCounts[name] ?? 0;
    const key = count === 0 ? name : `${name}${count}`;
    nameCounts[name] = count + 1;

    obj[key] = `${operator}.${Array.isArray(value) ? value.join(',') : value}`;

    return obj;
  }, {});
}

function decodePropertyName(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseUniversalEventPropertyFilters(
  query: Record<string, any>,
): EventPropertyFilter[] {
  return Object.entries(query).flatMap(([key, val]) => {
    if (!EVENT_PROPERTY_FILTER_PARAM.test(key)) {
      return [];
    }

    const stringValue = String(val);
    const match = stringValue.match(/^(\d+)\.([^.]+)\.([^.]+)\.(.*)$/);
    const explicitDataType = match ? Number(match[1]) : undefined;
    const operator = resolveOperator(match?.[2]);
    const propertyName = match?.[3] ? decodePropertyName(match[3]) : undefined;
    const value = match?.[4];

    if (
      !propertyName ||
      !operator ||
      explicitDataType === undefined ||
      !isValidEventDataType(explicitDataType) ||
      value === undefined
    ) {
      return [];
    }

    return [
      {
        propertyName,
        dataType: explicitDataType,
        operator,
        value,
      },
    ];
  });
}

export function parseSessionPropertyFilters(query: Record<string, any>): SessionPropertyFilter[] {
  return Object.entries(query).flatMap(([key, val]) => {
    if (!SESSION_PROPERTY_FILTER_PARAM.test(key)) {
      return [];
    }

    const stringValue = String(val);
    const match = stringValue.match(/^(\d+)\.([^.]+)\.([^.]+)\.(.*)$/);
    const explicitDataType = match ? Number(match[1]) : undefined;
    const operator = resolveOperator(match?.[2]);
    const propertyName = match?.[3] ? decodePropertyName(match[3]) : undefined;
    const value = match?.[4];

    if (
      !propertyName ||
      !operator ||
      explicitDataType === undefined ||
      !isValidEventDataType(explicitDataType) ||
      value === undefined
    ) {
      return [];
    }

    return [
      {
        propertyName,
        dataType: explicitDataType,
        operator,
        value,
      },
    ];
  });
}
