// Tasklist-MoC 允许 N/A（Allow NA）字段与页面集成测试
// 运行：node --test tasklist-allow-na.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractScript } from './strategy-test-utils.mjs';

function loadValidation() {
  return new Function(extractScript(fs.readFileSync('Validation_JS.html', 'utf8')) +
    '; return { tasklistFillMeasurementDefaults_ };')();
}

function loadPdM() {
  return new Function(extractScript(fs.readFileSync('Tasklist_PdM_JS.html', 'utf8')) +
    '; return { tasklistIsPdM_, tasklistAllowNA_, tasklistPdMCellClass_, tasklistPdMRow_, tasklistPdMStyles_ };')();
}

test('tasklistFillMeasurementDefaults_ 为存量行补齐默认 Allow NA = N，保留已有 Y', () => {
  const { tasklistFillMeasurementDefaults_ } = loadValidation();
  const legacy = { 'Task No': '6AX-01' };
  tasklistFillMeasurementDefaults_(legacy);
  assert.equal(legacy['Allow NA'], 'N');
  assert.equal(legacy['Photo Required'], 'N');

  const enabled = { 'Task No': '6AX-36 - PdM', 'Allow NA': 'Y', 'Photo Required': 'Y' };
  tasklistFillMeasurementDefaults_(enabled);
  assert.equal(enabled['Allow NA'], 'Y');
  assert.equal(enabled['Photo Required'], 'Y');
});

test('编辑页包含允许 N/A 列、默认值、变更比对与双击保护', () => {
  const html = fs.readFileSync('Tasklist_MoC_Modify.html', 'utf8');
  const js = fs.readFileSync('Tasklist_MoC_Modify_JS.html', 'utf8');
  assert.ok(html.includes('colspan="10"'), '分组表头 colspan 应更新为 10');
  assert.ok(html.includes('允许 N/A'));
  assert.ok(html.includes('Allow N/A'));
  assert.ok(js.includes('{ data: "Allow NA" }'));
  assert.ok(js.includes('allow-na-select'));
  assert.ok(js.includes('"Allow NA": "N"'));
  const pmFields = js.match(/const PM_FIELDS = \[([\s\S]*?)\];/);
  assert.ok(pmFields && pmFields[1].includes("'Allow NA'"), 'PM_FIELDS 应包含 Allow NA');
  assert.ok(js.includes('columnIndex === 22 || columnIndex === 23 || columnIndex === 24 || columnIndex === 25'));
});

test('新建页包含允许 N/A 列、默认值、空值排除与双击保护', () => {
  const html = fs.readFileSync('Tasklist_Create.html', 'utf8');
  const js = fs.readFileSync('Tasklist_Create_JS.html', 'utf8');
  assert.ok(html.includes('允许 N/A'));
  assert.ok(html.includes('Allow N/A'));
  assert.ok(js.includes('{ data: "Allow NA" }'));
  assert.ok(js.includes('allow-na-select'));
  assert.ok(js.includes('"Allow NA": "N"'));
  assert.ok(js.includes('key === "Allow NA"'));
  assert.ok(js.includes('columnIndex === 22 || columnIndex === 23 || columnIndex === 24'));
});

test('审批与查阅共用模块正确标记可N/A、PdM 与组合徽章', () => {
  const api = loadPdM();
  assert.equal(api.tasklistAllowNA_({ 'Allow NA': 'Y' }), true);
  assert.equal(api.tasklistAllowNA_({ 'Allow NA': ' y ' }), true);
  assert.equal(api.tasklistAllowNA_({ 'Allow NA': 'N' }), false);
  assert.equal(api.tasklistAllowNA_({}), false);

  assert.equal(api.tasklistPdMCellClass_({ 'PdM?': '否/ No', 'Allow NA': 'Y' }, 'Task No'), 'tasklist-allow-na-task-no');
  assert.equal(
    api.tasklistPdMCellClass_({ 'PdM?': '是/ Yes', 'Allow NA': 'Y' }, 'Task No'),
    'tasklist-pdm-task-no tasklist-allow-na-task-no'
  );
  assert.equal(api.tasklistPdMCellClass_({ 'PdM?': '否/ No', 'Allow NA': 'Y' }, 'Section'), '');

  function el() {
    const classes = new Set();
    const attrs = new Map();
    return {
      classList: {
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
        contains(name) { return classes.has(name); },
      },
      setAttribute(k, v) { attrs.set(k, v); },
      removeAttribute(k) { attrs.delete(k); },
      getAttribute(k) { return attrs.get(k); },
    };
  }
  const row = el();
  row.cells = [el(), el()];
  const frozen = Object.freeze({ 'Task No': '6AX-36 - PdM', 'PdM?': '是/ Yes', 'Allow NA': 'Y' });
  api.tasklistPdMRow_(row, frozen);
  assert.equal(row.cells[1].classList.contains('tasklist-pdm-task-no'), true);
  assert.equal(row.cells[1].classList.contains('tasklist-allow-na-task-no'), true);
  assert.match(row.cells[1].getAttribute('aria-label'), /允许标记 N\/A/);

  api.tasklistPdMRow_(row, { 'Task No': '6AX-01', 'PdM?': '否/ No', 'Allow NA': 'N' });
  assert.equal(row.cells[1].classList.contains('tasklist-allow-na-task-no'), false);
  assert.equal(row.cells[1].getAttribute('aria-label'), undefined);
  assert.ok(api.tasklistPdMStyles_().includes('可N/A'));
});
