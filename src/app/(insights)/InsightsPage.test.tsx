import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { act, useSyncExternalStore } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { InsightsApp } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import { browser } from './components/data';
import { Hydrated } from './components/Hydrated';
import { InsightsPage } from './InsightsPage';
import { InsightsProviders } from './InsightsProviders';

// Next keeps useSearchParams in step with history.pushState. This does the same for the test.
const listeners = new Set<() => void>();

vi.mock('next/navigation', () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        listener => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => window.location.search,
        () => window.location.search,
      ),
    ),
}));

const row = (value: string, label: string, users: number, count = users) => ({
  value,
  label,
  users,
  count,
});

const breakdown = (app: InsightsApp, id: string, rows: ReturnType<typeof row>[]) => ({
  id,
  ...DIMENSIONS[app][id],
  total: rows.length,
  top: rows[0]?.users ?? 0,
  rows,
});

const metric = (id: string, label: string, value: number) => ({
  id,
  label,
  help: `About ${label}`,
  unit: 'count',
  better: 'higher',
  value,
  previous: value / 2,
  series: [value, value],
  previousSeries: [1, 2],
});

const range = {
  startAt: '2026-03-01T00:00:00.000Z',
  endAt: '2026-03-02T23:59:59.999Z',
  timezone: 'UTC',
  unit: 'day',
  buckets: ['2026-03-01T00:00', '2026-03-02T00:00'],
  previous: {
    startAt: '2026-02-27T00:00:00.000Z',
    endAt: '2026-02-28T23:59:59.999Z',
    buckets: ['2026-02-27T00:00', '2026-02-28T00:00'],
    isComplete: true,
  },
};

let requests: URL[];
let failing: string | null;
let layout: unknown;
let events: unknown[];
let isMapThere: boolean;
let countries: number;

function answer(app: InsightsApp, route: string, search: URLSearchParams) {
  switch (route) {
    case 'summary':
      return {
        app,
        range,
        since: '2026-01-01T00:00:00.000Z',
        filters: search.has('country') ? [{ id: 'country', value: 'DE', label: 'Germany' }] : [],
        metrics: [metric('users', 'Active users', 40), metric('sessions', 'Sessions', 90)],
        hours: Array.from({ length: 7 }, () => new Array(24).fill(1)),
        versions: [{ label: '1.0.0', series: [3, 4] }],
        breakdowns: Object.keys(DIMENSIONS[app]).map(id =>
          id === 'country'
            ? {
                ...breakdown(app, id, [row('DE', 'Germany', 7), row('FR', 'France', 3)]),
                total: countries,
              }
            : breakdown(app, id, []),
        ),
      };
    case 'properties':
      return {
        app,
        range,
        breakdowns: [breakdown(app, 'agent', [row('claude', 'Claude Code', 5)])],
      };
    case 'live':
      return { app, minutes: 60, users: 4, countries: [], places: [], events };
    case 'breakdown':
      return {
        ...breakdown(app, 'country', [row('DE', 'Germany', 7)]),
        limit: 500,
        offset: 0,
      };
    case 'layout':
      return layout;
    default:
      return null;
  }
}

function open(app: InsightsApp, search = '') {
  window.history.replaceState(null, '', `/${app}${search}`);

  return render(
    <InsightsProviders>
      <InsightsPage app={app} />
    </InsightsProviders>,
  );
}

const panel = async (id: string) =>
  waitFor(() => {
    const found = document.getElementById(`panel-${id}`);
    expect(found).not.toBeNull();
    return within(found);
  });

beforeEach(() => {
  requests = [];
  failing = null;
  events = [];
  isMapThere = true;
  countries = 2;
  layout = { app: 'desktop', isDefault: true, canEdit: true, panels: [] };
  localStorage.clear();

  const push = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, 'pushState').mockImplementation((...change) => {
    push(...change);
    for (const listener of listeners) listener();
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly report: (entries: unknown[]) => void) {}
      observe() {
        this.report([{ contentRect: { width: 600 } }]);
      }
      disconnect() {}
    },
  );
  // Nothing far down the page has come near the screen yet.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(input, 'http://localhost');
      const [, , , app, route] = url.pathname.split('/');
      requests.push(url);

      if (url.pathname.endsWith('.json')) {
        return isMapThere
          ? Response.json({
              features: [
                {
                  id: 'DEU',
                  properties: { name: 'Germany' },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [6, 47],
                        [15, 47],
                        [15, 55],
                      ],
                    ],
                  },
                },
              ],
            })
          : new Response(null, { status: 503 });
      }

      return failing === route
        ? Response.json({ error: { message: 'The database is away.' } }, { status: 500 })
        : Response.json(answer(app as InsightsApp, route, url.searchParams));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('InsightsPage', () => {
  test('asks for everything on screen at once, and nothing for panels far below', async () => {
    open('desktop');
    await (await panel('country')).findByText('Germany');

    expect(requests.map(({ pathname }) => pathname.split('/').at(-1)).sort()).toEqual([
      'layout',
      'live',
      'properties',
      'summary',
    ]);
  });

  test('a click on a row filters the whole page, and a second one stops it', async () => {
    open('desktop');
    fireEvent.click(await (await panel('country')).findByRole('button', { name: /Germany/ }));

    expect(window.location.search).toBe('?country=DE');
    // The filter goes to both requests, and the chip names it in words.
    await waitFor(() =>
      expect(
        requests.filter(({ searchParams }) => searchParams.get('country') === 'DE'),
      ).toHaveLength(2),
    );
    const filters = await screen.findByRole('list', { name: 'Filters' });
    await within(filters).findByText('Germany');

    fireEvent.click(within(filters).getByRole('button', { name: /Germany/ }));
    expect(window.location.search).toBe('');
  });

  test('under a base path, a filter keeps the app where it is', async () => {
    vi.stubEnv('basePath', '/stats');
    open('desktop');
    fireEvent.click(await (await panel('country')).findByRole('button', { name: /Germany/ }));

    expect(window.location.pathname + window.location.search).toBe('/stats/desktop?country=DE');
  });

  test('picking a row of the whole list closes it as a dialog, which returns the focus', async () => {
    const close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    });
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = close;
    countries = 60;
    open('desktop');
    fireEvent.click(await (await panel('country')).findByRole('button', { name: 'All 60' }));

    const whole = within(await screen.findByRole('dialog', { name: 'Countries' }));
    fireEvent.click(await whole.findByRole('button', { name: /Germany/ }));

    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.search).toBe('?country=DE');
  });

  test('a list as long as is kept does not say it is all there is', async () => {
    countries = 500;
    open('desktop');

    await (await panel('country')).findByRole('button', { name: 'Top 500' });
  });

  test('a layout that is saved goes to the account, and the page draws what comes back', async () => {
    open('desktop');
    await panel('country');
    fireEvent.click(await screen.findByRole('button', { name: /Edit layout/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hide Countries' }));
    layout = {
      app: 'desktop',
      isDefault: false,
      canEdit: true,
      panels: [{ id: 'country', size: 'half', hidden: true }],
    };
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await panel('version');

    const [address, sent] = vi
      .mocked(fetch)
      .mock.calls.find(([, init]) => init?.method === 'PUT') as [string, RequestInit];
    expect(address).toBe('/api/insights/desktop/layout');
    expect(JSON.parse(sent.body as string).panels).toContainEqual({
      id: 'country',
      size: 'half',
      hidden: true,
    });
    expect(document.getElementById('panel-country')).toBeNull();
  });

  test('a panel that breaks on its answer says so, and the rest stays', async () => {
    // React reports what a boundary caught, and jsdom does too.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    events = [{ at: '2026-03-02T12:00:00.000Z', label: {}, where: '/' }];
    open('desktop');

    await (await panel('live')).findByText('This could not be shown.');
    await (await panel('country')).findByText('Germany');
  });

  test('the latest events are cut short like any other list, and open in full', async () => {
    // jsdom has no dialogs of its own.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    events = Array.from({ length: 12 }, (_, index) => ({
      at: '2026-03-02T12:00:00.000Z',
      name: 'app_launch',
      label: `Event ${index + 1}`,
      where: '1.0.0',
      country: 'DE',
      countryName: 'Germany',
    }));
    open('desktop');
    const live = await panel('live');
    await live.findByText('Event 8');

    expect(live.queryByText('Event 9')).toBeNull();
    expect(live.getByText('active now').textContent).toBe('4 active now');

    fireEvent.click(live.getByRole('button', { name: 'Latest 12' }));
    const whole = within(await screen.findByRole('dialog', { name: 'Latest activity' }));
    whole.getByText('Event 12');
    whole.getByText(/active in the last hour/);
  });

  test('a number in the headline picks what the chart shows', async () => {
    open('desktop');
    const headline = within(await screen.findByRole('region', { name: 'Overview' }));
    const sessions = await headline.findByRole('button', { name: /Sessions/ });

    expect(headline.getByRole('heading', { name: 'Active users' })).toBeDefined();
    fireEvent.click(sessions);
    expect(headline.getByRole('heading', { name: 'Sessions' })).toBeDefined();
    expect(sessions.getAttribute('aria-pressed')).toBe('true');
  });

  test('one request that fails takes only its own panels with it', async () => {
    failing = 'properties';
    open('desktop');

    await (await panel('agent')).findByText(/The database is away/);
    await (await panel('country')).findByText('Germany');
  });

  test('a map that does not load says so, and trying again asks for the map', async () => {
    isMapThere = false;
    open('desktop');
    const country = await panel('country');
    await country.findByText('Germany');
    fireEvent.click(country.getByRole('button', { name: 'Show on a map' }));
    await country.findByText(/The map did not load/);

    isMapThere = true;
    fireEvent.click(country.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(document.querySelector('#panel-country [data-code="DE"]')).not.toBeNull(),
    );
  });

  test('draws a saved layout: its order, its sizes, and nothing hidden', async () => {
    layout = {
      app: 'desktop',
      isDefault: false,
      canEdit: false,
      panels: [
        { id: 'country', size: 'full', hidden: false },
        { id: 'versionHistory', size: 'half', hidden: true },
        // From a release this page is older than.
        { id: 'unheardOf', size: 'half', hidden: false },
      ],
    };
    open('desktop');
    await panel('country');
    const drawn = [...document.querySelectorAll<HTMLElement>('[id^="panel-"]')];

    expect(drawn.find(({ id }) => id === 'panel-country').dataset.size).toBe('full');
    expect(drawn.map(({ id }) => id)).not.toContain('panel-versionHistory');
    expect(drawn.map(({ id }) => id)).not.toContain('panel-unheardOf');
    expect(screen.queryByRole('button', { name: /Edit layout/ })).toBeNull();
  });

  test('takes over the page the server drew, then shows the layout the browser remembers', async () => {
    window.history.replaceState(null, '', '/desktop');
    const page = (
      <InsightsProviders>
        <Hydrated>
          <InsightsPage app="desktop" />
        </Hydrated>
      </InsightsProviders>
    );
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(page);
    localStorage.setItem('kangentic.insights.layout.desktop', JSON.stringify(layout));
    // Only what the browser remembers can draw a panel here: the server never answers.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(container, page, { onRecoverableError }));

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('#panel-country')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Edit layout/ })).toBeDefined();
    act(() => root.unmount());
    container.remove();
  });

  test('another app keeps the range and drops the filters', async () => {
    open('desktop', '?period=7d&version=1.0.0');
    const apps = within(await screen.findByRole('navigation', { name: 'Apps' }));

    expect(apps.getByRole('link', { name: 'Website' }).getAttribute('href')).toBe(
      '/website?period=7d',
    );
    expect(apps.getByRole('link', { name: 'Desktop' }).getAttribute('aria-current')).toBe('page');
  });

  test('the logo clears the page of the app that is open, by its name', async () => {
    open('desktop', '?country=DE');

    // At the root address the router would write an entry that does not say which app it showed.
    expect(await screen.findByRole('link', { name: 'Kangentic Analytics' })).toHaveAttribute(
      'href',
      '/desktop',
    );
  });

  test('the days to pick from end today, in the timezone the reader picked', async () => {
    localStorage.setItem('kangentic.preferences', JSON.stringify({ timezone: 'Asia/Tokyo' }));
    // The evening of the 1st in UTC, and the morning of the 2nd in Tokyo.
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-03-01T21:00:00Z'));
    open('desktop');
    fireEvent.click(await screen.findByRole('button', { name: /Pick the days/ }));

    const from = await screen.findByLabelText('From');
    const to = screen.getByLabelText('To');
    expect(from).toHaveValue('2026-02-17');
    expect(from).toHaveAttribute('max', '2026-03-02');
    expect(to).toHaveValue('2026-03-02');
    expect(to).toHaveAttribute('max', '2026-03-02');
  });

  test('the menu leads to Settings and out, and nowhere else', async () => {
    open('desktop');
    fireEvent.click(await screen.findByRole('button', { name: 'Menu' }));
    const menu = screen.getByRole('button', { name: 'Menu' }).parentElement;

    expect(
      within(menu)
        .getAllByRole('link')
        .map(link => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Settings', '/settings'],
      ['Sign out', '/logout'],
    ]);
  });

  test('dark mode is a button of its own, and stays picked', async () => {
    document.documentElement.dataset.theme = 'light';
    open('desktop');
    const button = await screen.findByRole('button', { name: 'Dark mode' });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    // As it is, not as JSON: the script that runs before the first paint compares the text.
    expect(localStorage.getItem('theme')).toBe('dark');

    fireEvent.click(button);
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  test('at the root address, a filter writes the address of the app it belongs to', async () => {
    open('desktop');
    window.history.replaceState(null, '', '/');
    fireEvent.click(await (await panel('country')).findByRole('button', { name: /Germany/ }));

    // A link copied from here opens the same app for whoever gets it.
    expect(window.location.pathname + window.location.search).toBe('/desktop?country=DE');
  });

  test('opens on the range its reader likes, and asks for that one alone', async () => {
    localStorage.setItem(
      'kangentic.preferences',
      JSON.stringify({ period: '30d', timezone: 'Asia/Tokyo' }),
    );
    open('desktop');
    await (await panel('country')).findByText('Germany');
    const summaries = requests.filter(({ pathname }) => pathname.endsWith('/summary'));

    expect(summaries.map(({ searchParams }) => searchParams.get('period'))).toEqual(['30d']);
    expect(summaries[0].searchParams.get('timezone')).toBe('Asia/Tokyo');

    // The one range an address leaves out is then the one it has to name.
    fireEvent.click(screen.getByRole('button', { name: '24h' }));
    expect(window.location.search).toBe('?period=24h');
  });

  test('someone who must still set up two factors goes where the setup is', async () => {
    const goTo = vi.spyOn(browser, 'goTo').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ error: { code: 'two-factor-error-setup-required' } }, { status: 403 }),
      ),
    );
    open('website');

    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login/two-factor/setup'));
    expect(goTo).not.toHaveBeenCalledWith('/login');
  });

  test('someone signed out goes to sign in, and comes back to the same view', async () => {
    const goTo = vi.spyOn(browser, 'goTo').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: { message: 'Unauthorized' } }, { status: 401 })),
    );
    open('website', '?period=7d');

    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login'));
    expect(JSON.stringify({ ...window.sessionStorage, ...window.localStorage })).toContain(
      '/website?period=7d',
    );
  });
});
