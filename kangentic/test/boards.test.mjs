// The four Umami boards as signed off on kangentic-relay task #30's canvas (6 Dec 2026), with the
// app bars trimmed to Users on task #1 (6 Dec 2026), and the Overview's app rows given their
// headline goals and its badges sent to each app's board on task #5 (7 Dec 2026), every app bar
// given its New users goal beside it on task #4 (7 Dec 2026), its tables labelled with what they
// count on task #8 (7 Dec 2026), and no row four panels wide, each goal's name and each app bar's
// metric printed once, each app bar unboxed and the Overview's headline rows set in one section per
// app on task #9 (7 Dec 2026), and a Regions panel right after every Countries panel on task #10
// (8 Dec 2026), pinned cell by cell. Also the rules that keep a layout renderable on our
// Umami (3.5.1 with our patches), and the command line that picks how a run treats them. Needs no
// Docker: it reads kangentic/scripts/ only. jobs.test.mjs proves the same layouts against a real
// server.
//
//   node --test kangentic/test/boards.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  APPS,
  BOARD_LAYOUTS,
  DESKTOP_WEBSITE_ID,
  GOALS,
  appBoardsFromParameters,
  boardDefinition,
  boardDefinitions,
  layoutFromParameters,
  parseCommandLine,
  readAdminPassword,
  sectionsFromParameters,
  stableId,
} from '../scripts/setup.mjs';

// From Umami 3.5.1: the component types and metric types in
// https://github.com/umami-software/umami/blob/v3.5.1/src/app/(main)/boards/boardComponentRegistry.tsx
// and MAX_COLUMNS in .../boards/[boardId]/boardConstants.ts. Re-check them on an Umami upgrade
// (kangentic/README.md, "Upgrade").
const COMPONENT_TYPES = [
  'WebsiteMetricsBar', 'EventsMetricsBar', 'Goal', 'Funnel', 'WebsiteChart', 'UTM', 'RealtimeHeader',
  'RealtimeChart', 'RealtimeActiveUsers', 'RevenueMetricsBar', 'RevenueChart', 'RevenueMetricsTable',
  'MetricsTable', 'WorldMap', 'WeeklyTraffic', 'EventsChart', 'EventProperties', 'TextBlock',
];
const METRIC_TYPES = [
  'path', 'fullPath', 'entry', 'exit', 'title', 'query', 'referrer', 'channel', 'country', 'region',
  'city', 'browser', 'os', 'device', 'language', 'screen', 'utmSource', 'utmMedium', 'utmCampaign',
  'utmContent', 'utmTerm', 'event', 'hostname',
];
const ROW_LIMITS = [5, 10, 20];
const MAX_COLUMNS = 4;
// Ours, not Umami's limit: Umami keeps a board column at least 300px wide (MIN_COLUMN_WIDTH in
// .../boards/[boardId]/boardConstants.ts) and scrolls a row sideways when its columns do not fit.
// Three columns and their gaps need 924px, which a 1280px window's board still has; a fourth needs
// 1236px and hides on a window under about 1560px wide (task #9).
const MAX_PANELS_IN_A_ROW = 3;
// From our Umami patch (umami-software/umami#4856), not 3.5.1: the tile ids each metrics bar's
// `metrics` prop picks from, as the options of its `metrics` field in boardComponentRegistry.tsx.
const METRICS_BAR_TILES = {
  WebsiteMetricsBar: ['visitors', 'visits', 'pageviews', 'bounceRate', 'visitDuration'],
  EventsMetricsBar: ['visitors', 'visits', 'events', 'uniqueEvents'],
};

// The signed-off design, one string per panel: component, app, title, then what it reads.
const PINNED = {
  Overview: [
    ['EventsMetricsBar desktop "Active users" visitors', 'Goal desktop "New users" goal:"New users (desktop)"'],
    ['Goal desktop "Started an agent session" goal:"Started an agent session"', 'Goal desktop "Finished a task" goal:"Finished a task"'],
    ['WebsiteMetricsBar web "Traffic"'],
    ['EventsMetricsBar mobile "Active users" visitors', 'Goal mobile "New users" goal:"New users (mobile)"'],
    ['Goal mobile "Sent a message" goal:"Sent a message"', 'Goal mobile "Answered a prompt" goal:"Answered a prompt"'],
    ['WebsiteChart desktop "Users per hour"', 'WebsiteChart web "Visitors per hour"', 'WebsiteChart mobile "Users per hour"'],
    ['MetricsTable desktop "Versions" title 10', 'MetricsTable web "Pages" path 10', 'MetricsTable mobile "Screens" title 10'],
    ['EventProperties desktop "Agents used" session_spawn.agent 10', 'MetricsTable web "Clicks" event 10', 'MetricsTable mobile "Actions" event 10'],
  ],
  Desktop: [
    ['EventsMetricsBar desktop "Active users" visitors', 'Goal desktop "New users" goal:"New users (desktop)"'],
    ['Goal desktop "Started an agent session" goal:"Started an agent session"', 'Goal desktop "Finished a task" goal:"Finished a task"'],
    ['Goal desktop "Used a feature" goal:"Used a feature"', 'Goal desktop "Hit an error" goal:"Hit an error"'],
    ['WebsiteChart desktop "Users per hour"'],
    ['MetricsTable desktop "Versions" title 10', 'MetricsTable desktop "Users by OS" os 5'],
    ['MetricsTable desktop "Countries" country 10', 'MetricsTable desktop "Regions" region 10'],
    ['EventProperties desktop "Agents used" session_spawn.agent 10', 'EventProperties desktop "Models used" session_exit.model 10'],
    ['EventProperties desktop "Features used" feature_used.feature 10', 'EventProperties desktop "Onboarding steps reached" onboarding_milestone.step 10'],
    ['EventProperties desktop "Updates" update_outcome.result 10', 'EventProperties desktop "Errors by source" app_error.source 10'],
    ['EventProperties desktop "Launches by OS and distro" app_launch.osName 10', 'EventProperties desktop "Launches by chip" app_launch.arch 10'],
    ['WeeklyTraffic desktop "When it is used"', 'MetricsTable desktop "Every event" event 20'],
  ],
  Website: [
    ['WebsiteMetricsBar web'],
    ['WebsiteChart web "Visitors per hour"'],
    ['MetricsTable web "Pages" path 10', 'MetricsTable web "Entry pages" entry 10', 'MetricsTable web "Referrers" referrer 10'],
    ['MetricsTable web "Channels" channel 10', 'MetricsTable web "Devices" device 5'],
    ['MetricsTable web "Countries" country 10', 'MetricsTable web "Regions" region 10'],
    ['MetricsTable web "Clicks" event 10', 'EventProperties web "Star button, by placement" star-cta.placement 10'],
    ['WeeklyTraffic web "When people visit"', 'EventProperties web "Downloads by placement" download.placement 10'],
  ],
  Mobile: [
    ['EventsMetricsBar mobile "Active users" visitors', 'Goal mobile "New users" goal:"New users (mobile)"'],
    ['Goal mobile "Sent a message" goal:"Sent a message"', 'Goal mobile "Answered a prompt" goal:"Answered a prompt"', 'Goal mobile "Created a task" goal:"Created a task"'],
    ['WebsiteChart mobile "Users per hour"'],
    ['MetricsTable mobile "Screens" title 10', 'EventProperties mobile "Versions" app_launch.appVersion 10', 'MetricsTable mobile "Users by OS" os 5'],
    ['EventProperties mobile "Paired to a desktop" app_launch.paired 10', 'EventProperties mobile "Background notifications" app_launch.notifications 10', 'EventProperties mobile "Relay" paired.relay 10'],
    ['MetricsTable mobile "Actions" event 10', 'EventProperties mobile "Prompts answered" prompt_answered.kind 10', 'EventProperties mobile "Attachments" attachment_sent.source 10'],
    ['MetricsTable mobile "Devices" device 5', 'MetricsTable mobile "Countries" country 10', 'MetricsTable mobile "Regions" region 10'],
  ],
};

function panelSummary(layoutCell) {
  const parts = [layoutCell.type, layoutCell.app];
  if (layoutCell.title) parts.push(JSON.stringify(layoutCell.title));
  if (layoutCell.goal !== undefined) parts.push(`goal:${JSON.stringify(layoutCell.goal)}`);
  const props = layoutCell.props ?? {};
  if (layoutCell.type === 'MetricsTable') parts.push(props.type, String(props.limit));
  if (layoutCell.type === 'EventProperties') parts.push(`${props.eventName}.${props.propertyName}`, String(props.limit));
  if (layoutCell.type in METRICS_BAR_TILES && props.metrics !== undefined) parts.push(props.metrics.join('+'));
  return parts.join(' ');
}

const websites = Object.fromEntries(APPS.map((app) => [app.key, app.id]));
const goals = Object.fromEntries(GOALS.map((goal, index) => [goal.name, `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`]));
const boards = Object.fromEntries(BOARD_LAYOUTS.map((layout, index) => [layout.name, `00000000-0000-4000-9000-${String(index + 1).padStart(12, '0')}`]));
const allCells = BOARD_LAYOUTS.flatMap((layout) => layout.rows.flat().map((layoutCell) => ({ board: layout.name, ...layoutCell })));

test('the four boards are the signed-off layout, panel for panel', () => {
  assert.deepEqual(BOARD_LAYOUTS.map((layout) => layout.name), ['Overview', 'Desktop', 'Website', 'Mobile']);
  const actual = Object.fromEntries(BOARD_LAYOUTS.map((layout) => [layout.name, layout.rows.map((cells) => cells.map(panelSummary))]));
  assert.deepEqual(actual, PINNED);
});

test('every panel is one our Umami can render', () => {
  const appKeys = APPS.map((app) => app.key);
  for (const layoutCell of allCells) {
    const where = `${layoutCell.board}: ${panelSummary(layoutCell)}`;
    assert.ok(COMPONENT_TYPES.includes(layoutCell.type), `${where} is not a 3.5.1 board component`);
    if (layoutCell.props?.metrics !== undefined) {
      const tiles = METRICS_BAR_TILES[layoutCell.type];
      assert.ok(tiles, `${where}: only a metrics bar takes a metrics choice`);
      const { metrics } = layoutCell.props;
      assert.ok(Array.isArray(metrics) && metrics.length > 0, `${where}: a metrics choice is a non-empty list`);
      for (const tile of metrics) assert.ok(tiles.includes(tile), `${where}: ${tile} is not a tile of ${layoutCell.type}`);
      // The editor stores a choice in tile order, so the layout must too, or a re-save reads as drift.
      assert.deepEqual(metrics, tiles.filter((tile) => metrics.includes(tile)), `${where}: tiles out of bar order`);
    }
    assert.ok(appKeys.includes(layoutCell.app), `${where} names no app`);
    if (layoutCell.type === 'MetricsTable') {
      assert.ok(METRIC_TYPES.includes(layoutCell.props?.type), `${where} has no 3.5.1 metric type`);
    }
    if (layoutCell.type === 'MetricsTable' || layoutCell.type === 'EventProperties') {
      assert.ok(ROW_LIMITS.includes(layoutCell.props?.limit), `${where} shows a row count the editor cannot pick`);
    }
    if (layoutCell.type === 'EventProperties') {
      assert.ok(layoutCell.props?.eventName && layoutCell.props?.propertyName, `${where} needs an event and a property`);
    }
  }
  for (const layout of BOARD_LAYOUTS) {
    for (const [rowIndex, cells] of layout.rows.entries()) {
      assert.ok(cells.length >= 1 && cells.length <= MAX_COLUMNS, `${layout.name} row ${rowIndex + 1} has ${cells.length} columns`);
    }
  }
});

test('no row is wider than a laptop window shows without a sideways scroll', () => {
  for (const layout of BOARD_LAYOUTS) {
    for (const [rowIndex, cells] of layout.rows.entries()) {
      assert.ok(cells.length <= MAX_PANELS_IN_A_ROW, `${layout.name} row ${rowIndex + 1} has ${cells.length} panels, and the last scrolls out of sight on a narrower window`);
    }
  }
});

test('every Goal panel points at a saved goal of its own app, and every saved goal is on a board', () => {
  const names = GOALS.map((goal) => goal.name);
  assert.equal(new Set(names).size, names.length, 'goal names must be unique: a Goal panel finds its goal by name');
  const goalPanels = allCells.filter((layoutCell) => layoutCell.type === 'Goal');
  for (const layoutCell of goalPanels) {
    const goal = GOALS.find((candidate) => candidate.name === layoutCell.goal);
    assert.ok(goal, `${layoutCell.board}: no saved goal named ${layoutCell.goal}`);
    assert.equal(goal.app, layoutCell.app, `${layoutCell.board}: goal ${goal.name} belongs to ${goal.app}`);
    // The panel is titled with its goal's name, beside its badge like every other panel, and our
    // patch's `showName: false` keeps Umami's goal card from heading itself with the name again
    // (task #9). An untitled panel left its header holding the badge alone, an empty strip. A name
    // that carries its app, as New users does, loses it in the title: the badge names the app.
    const appSuffix = ` (${goal.app})`;
    const expectedTitle = goal.name.endsWith(appSuffix) ? goal.name.slice(0, -appSuffix.length) : goal.name;
    assert.equal(layoutCell.title, expectedTitle, `${layoutCell.board}: Goal panel ${goal.name} is not titled with its goal`);
    assert.doesNotMatch(layoutCell.title, /\((desktop|web|mobile)\)/, `${layoutCell.board}: Goal panel ${goal.name} names its app beside the badge that names it`);
    assert.equal(layoutCell.props?.showName, false, `${layoutCell.board}: Goal panel ${goal.name} would print its name twice`);
  }
  assert.deepEqual(new Set(goalPanels.map((layoutCell) => layoutCell.goal)), new Set(names));
  for (const layoutCell of allCells.filter((candidate) => candidate.type !== 'Goal')) {
    assert.equal(layoutCell.goal, undefined, `${layoutCell.board}: only a Goal panel names a goal`);
  }
});

test('active users lead every board, and the apps never show page-view metrics', () => {
  const leads = Object.fromEntries(BOARD_LAYOUTS.map((layout) => [layout.name, panelSummary(layout.rows[0][0])]));
  assert.deepEqual(leads, {
    Overview: 'EventsMetricsBar desktop "Active users" visitors',
    Desktop: 'EventsMetricsBar desktop "Active users" visitors',
    Website: 'WebsiteMetricsBar web',
    Mobile: 'EventsMetricsBar mobile "Active users" visitors',
  });
  // Views, bounce rate and session length mean nothing for an app that sends one page view per
  // hour while it is open (the BOARD_LAYOUTS comment in setup.mjs).
  for (const layoutCell of allCells.filter((candidate) => candidate.app !== 'web')) {
    assert.notEqual(layoutCell.type, 'WebsiteMetricsBar', `${layoutCell.board}: ${panelSummary(layoutCell)}`);
  }
  // Every app bar shows Users and its change only (the owner's decision on task #1, 6 Dec 2026),
  // and that one tile carries no label of its own: the panel's title, Active users, names it
  // (task #9), so `showLabels: false`, our patch on EventsMetricsBar, keeps it from saying so twice.
  // Nor a box of its own inside the panel's (`framed: false`, the same patch's other prop, task #9).
  const appBars = allCells.filter((candidate) => candidate.app !== 'web' && candidate.type === 'EventsMetricsBar');
  assert.equal(appBars.length, 4);
  for (const layoutCell of appBars) {
    assert.deepEqual(layoutCell.props?.metrics, ['visitors'], `${layoutCell.board}: ${panelSummary(layoutCell)}`);
    assert.equal(layoutCell.props?.showLabels, false, `${layoutCell.board}: ${panelSummary(layoutCell)} labels its one tile under a title that names it`);
    assert.equal(layoutCell.props?.framed, false, `${layoutCell.board}: ${panelSummary(layoutCell)} boxes its one tile inside the panel's box`);
  }
});

// A Goal panel's layout names only its goal, not the event the goal counts, so nothing else pins
// which event New users counts, and a mistyped event would read zero on every board without
// failing anything.
test("New users sits beside every app's Users bar and counts the once-per-install first_launch", () => {
  assert.deepEqual(GOALS.filter((goal) => goal.event === 'first_launch'), [
    { app: 'desktop', name: 'New users (desktop)', event: 'first_launch' },
    { app: 'mobile', name: 'New users (mobile)', event: 'first_launch' },
  ]);
  let appBarCount = 0;
  for (const layout of BOARD_LAYOUTS) {
    for (const cells of layout.rows) {
      for (const [columnIndex, layoutCell] of cells.entries()) {
        if (layoutCell.type !== 'EventsMetricsBar' || layoutCell.app === 'web') continue;
        appBarCount += 1;
        const beside = cells[columnIndex + 1];
        const where = `${layout.name}: beside ${panelSummary(layoutCell)}`;
        assert.equal(beside?.type, 'Goal', `${where} is no Goal panel`);
        const goal = GOALS.find((candidate) => candidate.name === beside.goal);
        assert.equal(goal?.app, layoutCell.app, `${where} is another app's goal`);
        assert.equal(goal.event, 'first_launch', `${where} counts ${goal.event}`);
      }
    }
  }
  assert.equal(appBarCount, 4, 'two app bars on the Overview, one leading each app board');
});

// What a metrics table's count counts, from Umami 3.5.1's metrics route
// (src/app/api/websites/[websiteId]/metrics/route.ts): `event` goes to getEventMetrics, which is
// count(*), so its rows are events and add up. Every other type counts distinct sessions, Umami's
// users, and on an event-level type (title, path, entry, referrer, channel) one user can sit on
// several rows. The header says which, the owner's call on task #8 (7 Dec 2026): `metric` is the
// stock ListTable header and `showPercentage` its stock percent column, while `showUniqueBadge` is
// our own patch's pill beside the header.
const EVENT_COUNT_TYPES = ['event'];

test('every metrics table names what it counts: events as Count, users as Users with the Unique pill and no percent', () => {
  const tables = allCells.filter((layoutCell) => layoutCell.type === 'MetricsTable');
  assert.ok(tables.length > 0);
  for (const layoutCell of tables) {
    const where = `${layoutCell.board}: ${panelSummary(layoutCell)}`;
    const { metric, showPercentage, showUniqueBadge } = layoutCell.props;
    const header = { metric, showPercentage, showUniqueBadge };
    if (EVENT_COUNT_TYPES.includes(layoutCell.props.type)) {
      assert.deepEqual(header, { metric: 'Count', showPercentage: undefined, showUniqueBadge: undefined }, `${where} counts events`);
    } else {
      assert.deepEqual(header, { metric: 'Users', showPercentage: false, showUniqueBadge: true }, `${where} counts unique users`);
      assert.ok(layoutCell.description, `${where} needs a description: only it says whether one user can sit on several rows`);
    }
  }
});

// A click on a country filters the whole board (Umami's FilterLink sets country=eq.<code> in the
// address), so the Regions panel beside it narrows to that country's states (task #10).
test('every Countries panel has its app\'s Regions panel right beside it', () => {
  let pairs = 0;
  for (const layout of BOARD_LAYOUTS) {
    for (const cells of layout.rows) {
      for (const [columnIndex, layoutCell] of cells.entries()) {
        if (layoutCell.type !== 'MetricsTable' || layoutCell.props.type !== 'country') continue;
        pairs += 1;
        const beside = cells[columnIndex + 1];
        const where = `${layout.name}: beside ${panelSummary(layoutCell)}`;
        assert.equal(beside?.type, 'MetricsTable', `${where} is no metrics table`);
        assert.equal(beside.props.type, 'region', `${where} is not a Regions panel`);
        assert.equal(beside.app, layoutCell.app, `${where} is another app's`);
      }
    }
  }
  assert.equal(pairs, 3, 'Desktop, Website and Mobile each carry one; the Overview none');
  for (const layoutCell of allCells.filter((candidate) => candidate.props?.type === 'city')) {
    assert.fail(`${layoutCell.board}: ${panelSummary(layoutCell)} shows cities, which sit close to identifying a person on a user base this size`);
  }
});

test("the Overview's badges open each app's board, and a board it opens opens none itself", () => {
  const appBoardsByBoard = Object.fromEntries(BOARD_LAYOUTS.filter((layout) => layout.appBoards).map((layout) => [layout.name, layout.appBoards]));
  assert.deepEqual(appBoardsByBoard, { Overview: { desktop: 'Desktop', web: 'Website', mobile: 'Mobile' } });
  const appKeys = APPS.map((app) => app.key);
  const boardNames = BOARD_LAYOUTS.map((layout) => layout.name);
  for (const [boardName, appBoards] of Object.entries(appBoardsByBoard)) {
    for (const [appKey, openedBoard] of Object.entries(appBoards)) {
      assert.ok(appKeys.includes(appKey), `${boardName}: ${appKey} is not an app`);
      assert.ok(boardNames.includes(openedBoard), `${boardName}: no board named ${openedBoard}`);
      assert.notEqual(openedBoard, boardName, `${boardName}: a badge opens its own board`);
      // setup() writes the boards in two passes, the opened boards first, which holds only while an
      // opened board opens none itself.
      const opened = BOARD_LAYOUTS.find((layout) => layout.name === openedBoard);
      assert.equal(opened.appBoards, undefined, `${openedBoard} is opened by ${boardName} and opens boards itself`);
    }
  }
});

// A section drops the badge of every panel for its app and heads itself with that app, so a panel of
// another app inside it would be the one panel on the board whose app nothing names. Umami starts a
// second container when a row leaves a section and a later one comes back, so a section's rows run
// unbroken.
test("the Overview sets each app's headline rows apart in that app's section, and no other board has sections", () => {
  const sectionsByBoard = Object.fromEntries(BOARD_LAYOUTS.filter((layout) => layout.sections).map((layout) => [layout.name, layout.sections]));
  assert.deepEqual(sectionsByBoard, {
    Overview: [
      { app: 'desktop', rows: [0, 1] },
      { app: 'web', rows: [2] },
      { app: 'mobile', rows: [3, 4] },
    ],
  });
  const appKeys = APPS.map((app) => app.key);
  for (const [boardName, sections] of Object.entries(sectionsByBoard)) {
    const layout = BOARD_LAYOUTS.find((candidate) => candidate.name === boardName);
    const seenRows = new Set();
    for (const section of sections) {
      const where = `${boardName}: section ${section.app}`;
      assert.ok(appKeys.includes(section.app), `${where} is not an app`);
      assert.ok(section.rows.length > 0, `${where} holds no rows`);
      for (const [position, rowIndex] of section.rows.entries()) {
        assert.ok(layout.rows[rowIndex], `${where} names no row ${rowIndex}`);
        assert.ok(!seenRows.has(rowIndex), `${where}: row ${rowIndex} is in two sections`);
        seenRows.add(rowIndex);
        if (position > 0) assert.equal(rowIndex, section.rows[position - 1] + 1, `${where}: rows out of order or broken`);
        for (const layoutCell of layout.rows[rowIndex]) {
          assert.equal(layoutCell.app, section.app, `${where}: ${panelSummary(layoutCell)} is another app's`);
        }
      }
    }
  }
});

test('boardDefinitions is what Umami stores: stable ids, website entities, goal ids, columns that fill the row', () => {
  const definitions = boardDefinitions({ websites, goals, boards });
  assert.deepEqual(boardDefinitions({ websites, goals, boards }), definitions, 'two calls must give the same board, ids included');
  const ids = [];
  for (const [boardIndex, board] of definitions.entries()) {
    assert.equal(board.name, BOARD_LAYOUTS[boardIndex].name);
    const sectionIds = (board.parameters.sections ?? []).map((section) => section.id);
    for (const section of board.parameters.sections ?? []) {
      ids.push(section.id);
      assert.equal(section.entityType, 'website');
      assert.ok(Object.values(websites).includes(section.entityId), `${board.name}: a section headed by no app`);
    }
    for (const row of board.parameters.rows) {
      ids.push(row.id);
      if (row.sectionId !== undefined) assert.ok(sectionIds.includes(row.sectionId), `${board.name}: a row in a section the board does not define`);
      assert.equal(row.size, undefined, 'Umami reads a row size as a share of the whole board');
      const totalSize = row.columns.reduce((sum, column) => sum + column.size, 0);
      assert.ok(Math.abs(totalSize - 100) < 1e-9, `${board.name}: a row's columns sum to ${totalSize}`);
      for (const column of row.columns) {
        ids.push(column.id);
        assert.equal(column.component.entityType, 'website');
        assert.ok(Object.values(websites).includes(column.component.entityId));
        if (column.component.type === 'Goal') {
          assert.ok(Object.values(goals).includes(column.component.props.reportId), `${board.name}: a Goal panel without its goal's id`);
          assert.equal(column.component.props.showName, false, `${board.name}: a Goal panel whose card prints the name again`);
        }
      }
    }
  }
  assert.equal(new Set(ids).size, ids.length, 'every section, row and column id is unique');
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(stableId('row', 'Desktop', 0), stableId('column', 'Desktop', 0, 0));
});

test('boardDefinitions stores sections by id, and stops on a section that names no app or row', () => {
  const definitions = Object.fromEntries(boardDefinitions({ websites, goals, boards }).map((board) => [board.name, board]));
  const overview = definitions.Overview.parameters;
  assert.deepEqual(overview.sections.map((section) => section.entityId), [websites.desktop, websites.web, websites.mobile]);
  const sectionIdOf = (rowIndex) => overview.rows[rowIndex].sectionId;
  assert.deepEqual([0, 1, 2, 3, 4].map(sectionIdOf), [
    overview.sections[0].id, overview.sections[0].id,
    overview.sections[1].id,
    overview.sections[2].id, overview.sections[2].id,
  ]);
  for (const rowIndex of [5, 6, 7]) assert.equal('sectionId' in overview.rows[rowIndex], false, `Overview row ${rowIndex + 1} sits in no section`);
  const overviewLayout = BOARD_LAYOUTS.find((layout) => layout.name === 'Overview');
  const unknownApp = { ...overviewLayout, sections: [{ app: 'watch', rows: [0] }] };
  assert.throws(() => boardDefinition(unknownApp, { websites, goals, boards }), /board Overview: no app "watch" for a section/);
  const missingRow = { ...overviewLayout, sections: [{ app: 'desktop', rows: [99] }] };
  assert.throws(() => boardDefinition(missingRow, { websites, goals, boards }), /board Overview: section desktop names no row 99/);
});

test("boardDefinitions stores the Overview's badge targets as entityBoards, website id to board id", () => {
  const definitions = Object.fromEntries(boardDefinitions({ websites, goals, boards }).map((board) => [board.name, board]));
  assert.deepEqual(definitions.Overview.parameters.entityBoards, {
    [websites.desktop]: boards.Desktop,
    [websites.web]: boards.Website,
    [websites.mobile]: boards.Mobile,
  });
  for (const name of ['Desktop', 'Website', 'Mobile']) {
    assert.deepEqual(Object.keys(definitions[name].parameters), ['rows'], `${name} sends no badge elsewhere`);
  }
  // The app boards need no board ids, which is what lets setup() write them first.
  const desktopLayout = BOARD_LAYOUTS.find((layout) => layout.name === 'Desktop');
  assert.deepEqual(boardDefinition(desktopLayout, { websites, goals }), definitions.Desktop);
  const overviewLayout = BOARD_LAYOUTS.find((layout) => layout.name === 'Overview');
  const { Mobile: _mobile, ...withoutMobile } = boards;
  assert.throws(() => boardDefinition(overviewLayout, { websites, goals, boards: withoutMobile }), /board Overview: no board named "Mobile" to open/);
  const unknownAppLayout = { ...overviewLayout, appBoards: { ...overviewLayout.appBoards, watch: 'Mobile' } };
  assert.throws(() => boardDefinition(unknownAppLayout, { websites, goals, boards }), /board Overview: no app "watch"/);
});

test('--print-boards reads a stored board back as its layout, even after Umami\'s editor touched it', () => {
  const definitions = boardDefinitions({ websites, goals, boards });
  for (const [boardIndex, board] of definitions.entries()) {
    assert.deepEqual(layoutFromParameters(board.parameters, { websites, goals }), BOARD_LAYOUTS[boardIndex].rows);
    assert.deepEqual(appBoardsFromParameters(board.parameters, { websites, boards }), BOARD_LAYOUTS[boardIndex].appBoards);
    assert.deepEqual(sectionsFromParameters(board.parameters, { websites }), BOARD_LAYOUTS[boardIndex].sections);
    // The editor stores its row limits as strings, sizes its own rows and columns, and may leave
    // empty props behind; none of that is a change to the layout.
    // Its save keeps the board's other parameters, entityBoards and sections among them, beside its
    // own rows, and each row's sectionId with the row (BoardEditBody.test.tsx pins that in Umami).
    const touched = {
      ...board.parameters,
      rows: board.parameters.rows.map((row) => ({
        ...row,
        size: 12.5,
        columns: row.columns.map((column) => {
          const props = column.component.props;
          const touchedProps = props?.limit === undefined ? (props ?? {}) : { ...props, limit: String(props.limit) };
          return { ...column, size: 40, component: { ...column.component, props: touchedProps } };
        }),
      })),
    };
    assert.deepEqual(layoutFromParameters(touched, { websites, goals }), BOARD_LAYOUTS[boardIndex].rows);
    assert.deepEqual(appBoardsFromParameters(touched, { websites, boards }), BOARD_LAYOUTS[boardIndex].appBoards);
    assert.deepEqual(sectionsFromParameters(touched, { websites }), BOARD_LAYOUTS[boardIndex].sections);
  }
});

test('--print-boards shows a section it cannot name by its raw id, a titled one by its title, and an empty one as empty', () => {
  const otherWebsiteId = '00000000-0000-4000-8000-0000000000fe';
  const stored = {
    sections: [
      { id: 'first', entityType: 'website', entityId: otherWebsiteId },
      { id: 'second', title: 'Notes' },
      { id: 'third', entityType: 'website', entityId: websites.mobile },
    ],
    rows: [{ id: 'a', sectionId: 'first', columns: [] }, { id: 'b', columns: [] }, { id: 'c', sectionId: 'second', columns: [] }],
  };
  assert.deepEqual(sectionsFromParameters(stored, { websites }), [
    { app: otherWebsiteId, rows: [0] },
    { title: 'Notes', rows: [2] },
    { app: 'mobile', rows: [] },
  ]);
  assert.equal(sectionsFromParameters({ rows: [], sections: [] }, { websites }), undefined);
  assert.equal(sectionsFromParameters(undefined, { websites }), undefined);
});

test('--print-boards shows a badge target it cannot name by its raw id', () => {
  const deletedBoardId = '00000000-0000-4000-9000-0000000000ff';
  const otherWebsiteId = '00000000-0000-4000-8000-0000000000fe';
  const stored = { rows: [], entityBoards: { [websites.desktop]: deletedBoardId, [otherWebsiteId]: boards.Mobile } };
  assert.deepEqual(appBoardsFromParameters(stored, { websites, boards }), { desktop: deletedBoardId, [otherWebsiteId]: 'Mobile' });
  assert.equal(appBoardsFromParameters({ rows: [], entityBoards: {} }, { websites, boards }), undefined);
  assert.equal(appBoardsFromParameters(undefined, { websites, boards }), undefined);
});

test('--print-boards shows a goal or app it cannot name by its raw id, and leaves a blank limit blank', () => {
  const deletedGoalId = '00000000-0000-4000-8000-0000000000ff';
  const otherWebsiteId = '00000000-0000-4000-8000-0000000000fe';
  const stored = {
    rows: [{
      columns: [
        { component: { type: 'Goal', entityId: websites.desktop, title: 'Gone', props: { reportId: deletedGoalId } } },
        { component: { type: 'MetricsTable', entityId: otherWebsiteId, props: { type: 'path', limit: '' } } },
      ],
    }],
  };
  assert.deepEqual(layoutFromParameters(stored, { websites, goals }), [[
    { type: 'Goal', app: 'desktop', title: 'Gone', goal: deletedGoalId },
    { type: 'MetricsTable', app: otherWebsiteId, props: { type: 'path', limit: '' } },
  ]]);
});

const NO_TARGET = { url: undefined, adminPasswordFile: undefined };

test('the command line takes only the flags it knows, one mode at a time', () => {
  assert.deepEqual(parseCommandLine([]), { mcpKeyOut: undefined, updateBoards: false, printBoards: false, ...NO_TARGET });
  assert.deepEqual(
    parseCommandLine(['--mcp-key-out', 'mcp-key', '--update-boards']),
    { mcpKeyOut: 'mcp-key', updateBoards: true, printBoards: false, ...NO_TARGET },
  );
  assert.deepEqual(parseCommandLine(['--print-boards']), { mcpKeyOut: undefined, updateBoards: false, printBoards: true, ...NO_TARGET });
  // A flag where the key file belongs would otherwise become the key file's name.
  assert.throws(() => parseCommandLine(['--mcp-key-out', '--update-boards']), { code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
  assert.throws(() => parseCommandLine(['--mcp-key-out']), { code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
  // A misspelled flag would otherwise run as a plain run, which leaves every board as it is.
  assert.throws(() => parseCommandLine(['--update-board']), { code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION' });
  assert.throws(() => parseCommandLine(['mcp-key']), { code: 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL' });
  assert.throws(() => parseCommandLine(['--print-boards', '--update-boards']), /takes no write flag/);
  assert.throws(() => parseCommandLine(['--print-boards', '--mcp-key-out', 'mcp-key']), /takes no write flag/);
});

/**
 * `/release` applies a layout unattended, so it needs a run that names the server and the
 * credential on the command line with no environment of its own and no secret in the argument
 * list. Neither flag is a write flag: they only say where to go and who to log in as, so
 * `--print-boards` still takes both.
 */
test('the command line takes the server and the admin password file, which --print-boards allows', () => {
  assert.deepEqual(
    parseCommandLine(['--update-boards', '--url', 'https://analytics.example', '--admin-password-file', 'secret.txt']),
    { mcpKeyOut: undefined, updateBoards: true, printBoards: false, url: 'https://analytics.example', adminPasswordFile: 'secret.txt' },
  );
  assert.deepEqual(
    parseCommandLine(['--print-boards', '--url', 'https://analytics.example', '--admin-password-file', 'secret.txt']),
    { mcpKeyOut: undefined, updateBoards: false, printBoards: true, url: 'https://analytics.example', adminPasswordFile: 'secret.txt' },
  );
  // Each takes a value, so a bare flag must not swallow the next one as its address or file name.
  assert.throws(() => parseCommandLine(['--url', '--update-boards']), { code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
  assert.throws(() => parseCommandLine(['--admin-password-file', '--update-boards']), { code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
});

/**
 * The password reaches the script as a file path, never as an argument, so it cannot land in a
 * shell history, a process list or an agent's transcript. An empty file is a missing secret, not
 * an empty password: it would otherwise try to log in with "" and report an auth failure instead.
 */
test('the admin password comes from its file when one is named, and the environment otherwise', () => {
  // Outside the repository on purpose: a killed run must not leave a file named admin-password
  // where the next `git add -A` would stage it into a public repo. `*.tmp` is not gitignored.
  const directory = mkdtempSync(path.join(os.tmpdir(), 'analytics-admin-password-'));
  const passwordFile = path.join(directory, 'umami-admin-password.txt');
  writeFileSync(passwordFile, 'from the file\n');
  try {
    assert.equal(
      readAdminPassword({ adminPasswordFile: passwordFile, environmentPassword: 'from the environment' }),
      'from the file',
      'the flag wins over the environment, so an exported password cannot redirect a named run',
    );
    assert.equal(readAdminPassword({ adminPasswordFile: undefined, environmentPassword: 'from the environment' }), 'from the environment');
    assert.equal(readAdminPassword({ adminPasswordFile: undefined, environmentPassword: undefined }), undefined);
    writeFileSync(passwordFile, '   \n');
    assert.throws(() => readAdminPassword({ adminPasswordFile: passwordFile }), /holds no admin password/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  assert.throws(() => readAdminPassword({ adminPasswordFile: passwordFile }), { code: 'ENOENT' });
});

// The nightly strip (kangentic/sql/strip-version-prefix.sql) exists only because these panels read
// the page title, which releases up to 0.70.0 sent as "Kangentic 0.70.0". It targets one website
// id, and a shell script on the box cannot import one, so the id is written out there as well.
test('the version prefix strip targets the Desktop app, and the panels it cleans still read the title', () => {
  const script = readFileSync(new URL('../scripts/strip-version-prefix.sh', import.meta.url), 'utf8');
  const written = /^desktop_website_id=([0-9a-fA-F-]+)$/m.exec(script);
  assert.ok(written, 'strip-version-prefix.sh must set desktop_website_id');
  assert.equal(written[1], DESKTOP_WEBSITE_ID, 'the id in the strip job and DESKTOP_WEBSITE_ID must not drift apart');

  const versionPanels = BOARD_LAYOUTS
    .flatMap((layout) => layout.rows.flat())
    .filter((boardCell) => boardCell.app === 'desktop' && boardCell.title === 'Versions');
  assert.equal(versionPanels.length, 2, 'the Overview and the Desktop board each carry one');
  for (const panel of versionPanels) {
    assert.equal(panel.type, 'MetricsTable');
    assert.equal(panel.props.type, 'title', 'a panel reading the path instead would leave the strip job with nothing to do');
  }
});
