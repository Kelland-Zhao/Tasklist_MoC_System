import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractScript } from './strategy-test-utils.mjs';

const src = extractScript(fs.readFileSync('Validation_JS.html', 'utf8'));
const api = new Function(
  `${src}; return { tasklistMissingFields_, tasklistMissingFieldsHtml_, tasklistFillMeasurementDefaults_, tasklistRowHasContent_ };`
)();

test('找出空值和「请选择」占位的行', () => {
  const rows = [
    { 'Task No': '6AX-01', 'Line Status': '运行', Strategy: 'RBM', Resource: '技术员/ Technician' },
    { 'Task No': '6AX-02', 'Line Status': '', Strategy: '请选择/ Please select', Resource: '  ' },
    { 'Task No': '6AX-03', 'Line Status': '停机', Strategy: 'TBM', Resource: '' },
  ];
  const missing = api.tasklistMissingFields_(rows, ['Line Status', 'Strategy', 'Resource']);
  assert.equal(missing.length, 2);
  assert.equal(missing[0].index, 2);
  assert.equal(missing[0].taskNo, '6AX-02');
  assert.deepEqual(missing[0].missing, ['Line Status', 'Strategy', 'Resource']);
  assert.deepEqual(missing[1].missing, ['Resource']);
});

test('全部填写时不返回缺失行', () => {
  const rows = [{ 'Task No': '6AX-01', 'Line Status': '运行', Strategy: 'RBM', Resource: '操作员/ OPC' }];
  assert.deepEqual(api.tasklistMissingFields_(rows, ['Line Status', 'Strategy', 'Resource']), []);
});

test('「请输入」也视为未填写', () => {
  const rows = [{ 'Task No': 'INJ-01', Status: '请输入', Frequency: '周检', Resource: '请输入' }];
  const missing = api.tasklistMissingFields_(rows, ['Status', 'Frequency', 'Resource']);
  assert.equal(missing.length, 1);
  assert.deepEqual(missing[0].missing, ['Status', 'Resource']);
});

test('提示 HTML 列出前 5 行并转义', () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({
    'Task No': 'T<' + i + '>',
    'Line Status': '',
    Strategy: 'RBM',
    Resource: '技术员/ Technician',
  }));
  const missing = api.tasklistMissingFields_(rows, ['Line Status', 'Strategy', 'Resource']);
  const html = api.tasklistMissingFieldsHtml_(missing, { 'Line Status': '设备状态 / Line Status' });
  assert.ok(html.includes('设备状态 / Line Status'));
  assert.ok(html.includes('另有 2 行'));
  assert.ok(html.includes('T&lt;0&gt;'));
  assert.ok(!html.includes('T<0>'));
});

test('四个入口都接入必填校验', () => {
  const pages = [
    ['Tasklist_MoC_Modify.html', 'Tasklist_MoC_Modify_JS.html', 'btn'],
    ['Tasklist_Create.html', 'Tasklist_Create_JS.html', 'btn'],
    ['Inspection_Edit.html', 'Inspection_Edit_JS.html', 'btn'],
    ['Inspection_Create.html', 'Inspection_Create_JS.html', 'btn'],
  ];
  pages.forEach(([htmlFile, jsFile]) => {
    const html = fs.readFileSync(htmlFile, 'utf8');
    const js = fs.readFileSync(jsFile, 'utf8');
    assert.ok(html.includes('include("Validation_JS")'), htmlFile);
    assert.ok(js.includes('tasklistMissingFields_('), jsFile);
    assert.ok(js.includes('tasklistMissingFieldsHtml_('), jsFile);
  });
});

test('预测性=否 时 PdM 字段为空不拦截', () => {
  const rows = [{
    'Task No': 'T1', 'Line Status': '运行', Strategy: 'RBM', Resource: '技术员/ Technician',
    'PdM?': '否/ No', Unit: '', Component: '', Logic: '', TagName: '', 'LL Limited': '', 'HH Limited': '',
  }];
  assert.deepEqual(
    api.tasklistMissingFields_(rows, ['Line Status', 'Strategy', 'Resource'], {
      field: 'PdM?',
      fields: ['Unit', 'Component', 'Logic', 'TagName', 'LL Limited', 'HH Limited'],
    }),
    []
  );
});

test('预测性=是 时 PdM 字段为空拦截，填齐则通过', () => {
  const rows = [
    { 'Task No': 'T1', 'Line Status': '运行', Strategy: 'RBM', Resource: '技术员/ Technician', 'PdM?': '是/ Yes', Unit: '', Component: '', Logic: '', TagName: '', 'LL Limited': '', 'HH Limited': '' },
    { 'Task No': 'T2', 'Line Status': '运行', Strategy: 'RBM', Resource: '技术员/ Technician', 'PdM?': '是', Unit: 'mm', Component: 'A', Logic: 'HighAlarm_Max', TagName: 'TAG1', 'LL Limited': '0', 'HH Limited': '10' },
  ];
  const missing = api.tasklistMissingFields_(rows, ['Line Status', 'Strategy', 'Resource'], {
    field: 'PdM?',
    fields: ['Unit', 'Component', 'Logic', 'TagName', 'LL Limited', 'HH Limited'],
  });
  assert.equal(missing.length, 1);
  assert.equal(missing[0].taskNo, 'T1');
  assert.deepEqual(missing[0].missing, ['Unit', 'Component', 'Logic', 'TagName', 'LL Limited', 'HH Limited']);
});

test('PdM 必填字段不含 LL/HH（允许为空）', () => {
  const rows = [{
    'Task No': 'FCS-43', 'Line Status': '运行', Strategy: 'RBM', Resource: '技术员/ Technician',
    'PdM?': '是/ Yes', Unit: '哥林柱', Component: '锁模机构', Logic: 'HighAlarm_Max', TagName: '哥林柱拉伸变形量',
    'LL Limited': '', 'HH Limited': '',
  }];
  assert.deepEqual(
    api.tasklistMissingFields_(rows, ['Line Status', 'Strategy', 'Resource'], {
      field: 'PdM?',
      fields: ['Unit', 'Component', 'Logic', 'TagName'],
    }),
    []
  );
});

test('两页 PdM 必填字段不包含 LL/HH', () => {
  for (const jsFile of ['Tasklist_MoC_Modify_JS.html', 'Tasklist_Create_JS.html']) {
    const js = fs.readFileSync(jsFile, 'utf8');
    assert.ok(!js.includes("'LL Limited', 'HH Limited']"), jsFile);
  }
});

test('旧清单行补齐测量字段默认值', () => {
  const row = { 'Task No': 'FCS-43', MachineType: '6AX' };
  api.tasklistFillMeasurementDefaults_(row);
  assert.equal(row['Photo Required'], 'N');
  assert.equal(row['Measurement Points'], '');
  assert.equal(row['Point Labels'], '');
  assert.equal(row['Measurement Unit'], '');
  assert.equal(row['PdM?'], '否/ No');
  assert.equal(row['Task No'], 'FCS-43');
});

test('已有字段不被覆盖', () => {
  const row = { 'PdM?': '是/ Yes', 'Measurement Points': 'S1', 'Photo Required': 'Y' };
  api.tasklistFillMeasurementDefaults_(row);
  assert.equal(row['PdM?'], '是/ Yes');
  assert.equal(row['Measurement Points'], 'S1');
  assert.equal(row['Photo Required'], 'Y');
});

test('修改页加载时补齐新字段再渲染表格', () => {
  const js = fs.readFileSync('Tasklist_MoC_Modify_JS.html', 'utf8');
  const fillIdx = js.indexOf('tasklistFillMeasurementDefaults_(row)');
  const addIdx = js.indexOf('table.rows.add(Tasklist[0]).draw()');
  assert.ok(fillIdx >= 0, 'modify page must call normalizer');
  assert.ok(addIdx > fillIdx, 'normalizer must run before rows.add');
});

const PM_CONTENT_FIELDS = [
  'Section', 'Function', 'Failure Mode', 'Task Type', 'Task Description',
  'Frecuency', 'Line Status', 'Resource', 'No Resources', 'Skill Level',
  'Tools & Equip', 'Estimated Time', 'Unit', 'Component', 'Logic',
  'TagName', 'LL Limited', 'HH Limited', 'Measurement Points',
  'Point Labels', 'Measurement Unit',
];
const PM_DEFAULT_VALUES = {
  Strategy: ['预防性/ Preventive'],
  'PdM?': ['否/ No'],
  'Photo Required': ['N'],
  'Allow NA': ['N'],
};
const PM_REQUIRED_FIELDS = [
  'Task No', 'Section', 'Function', 'Failure Mode', 'Task Type',
  'Task Description', 'Frecuency', 'Line Status', 'Strategy',
  'Resource', 'No Resources', 'Skill Level', 'Tools & Equip', 'Estimated Time',
];
const IN_CONTENT_FIELDS = [
  'Unit', 'Parts', 'Inspection Std', 'Tool', 'Method',
  'Status', 'Frequency', 'Resource',
];

function makeBlankPmRow(taskNo) {
  return {
    MachineType: '自动缠绕线',
    'Task No': taskNo,
    Section: '',
    Function: '',
    'Failure Mode': '',
    'Task Type': '',
    'Task Description': '',
    Frecuency: '',
    'Line Status': '',
    Strategy: '预防性/ Preventive',
    Resource: '',
    'No Resources': '',
    'Skill Level': '',
    'Tools & Equip': '',
    'Estimated Time': '',
    'PdM?': '否/ No',
    Unit: '',
    Component: '',
    Logic: '',
    TagName: '',
    'LL Limited': '',
    'HH Limited': '',
    'Measurement Points': '',
    'Point Labels': '',
    'Measurement Unit': '',
    'Photo Required': 'N',
    'Allow NA': 'N',
  };
}

function makeFilledPmRow(taskNo) {
  return Object.assign(makeBlankPmRow(taskNo), {
    Section: '摇臂机',
    Function: '发热丝',
    'Failure Mode': '异物',
    'Task Type': '清洁',
    'Task Description': '检查发热丝有无异物粘，清理',
    Frecuency: '一月',
    'Line Status': '停机',
    Resource: '技术员/ Technician',
    'No Resources': '1',
    'Skill Level': '1',
    'Tools & Equip': '钳工用具',
    'Estimated Time': '5',
  });
}

function makeBlankInRow() {
  return {
    'Machine Type': '自动缠绕线',
    Unit: '',
    Parts: '',
    'Inspection Std': '',
    Tool: '',
    Method: '',
    Status: '',
    Frequency: '',
    Resource: '',
    Process: 'PK',
  };
}

function makeFilledInRow() {
  return Object.assign(makeBlankInRow(), {
    Unit: '加热系统',
    Parts: '发热丝',
    'Inspection Std': '无异物',
    Tool: 'NA',
    Method: '目测',
    Status: '停机/ Stop',
    Frequency: '周检/ Weekly',
    Resource: '技术员/ Technician',
  });
}

test('tasklistRowHasContent_ 正确识别保养空白行与已编辑行', () => {
  assert.equal(api.tasklistRowHasContent_(makeBlankPmRow('自动缠绕线-31'), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES), false);
  assert.equal(api.tasklistRowHasContent_(makeBlankPmRow(''), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES), false);

  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankPmRow('自动缠绕线-27'), { Section: '对中机构' }), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES),
    true
  );
  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankPmRow('自动缠绕线-27'), { Strategy: '预测性/ Predictive' }), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES),
    true
  );
  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankPmRow('自动缠绕线-27'), { 'PdM?': '是/ Yes' }), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES),
    true
  );
  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankPmRow('自动缠绕线-27'), { 'Photo Required': 'Y' }), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES),
    true
  );
  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankPmRow('自动缠绕线-27'), { 'Allow NA': 'Y' }), PM_CONTENT_FIELDS, PM_DEFAULT_VALUES),
    true
  );
});

test('tasklistRowHasContent_ 正确识别点检空白行与已编辑行', () => {
  assert.equal(api.tasklistRowHasContent_(makeBlankInRow(), IN_CONTENT_FIELDS), false);
  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankInRow(), { Status: '开机/ Start' }), IN_CONTENT_FIELDS),
    true
  );
  assert.equal(
    api.tasklistRowHasContent_(Object.assign(makeBlankInRow(), { Unit: '气缸' }), IN_CONTENT_FIELDS),
    true
  );
});

test('新建保养 skipEmpty：仅填前 26 行、27-30 清空 Task No、31-100 保留预置 Task No 时校验通过', () => {
  const rows = [];
  for (let i = 1; i <= 100; i++) {
    if (i <= 26) {
      rows.push(makeFilledPmRow('自动缠绕线-' + String(i).padStart(2, '0')));
    } else if (i <= 30) {
      rows.push(makeBlankPmRow(''));
    } else {
      rows.push(makeBlankPmRow('自动缠绕线-' + String(i).padStart(2, '0')));
    }
  }
  const missing = api.tasklistMissingFields_(
    rows,
    PM_REQUIRED_FIELDS,
    { field: 'PdM?', fields: ['Unit', 'Component', 'Logic', 'TagName'] },
    { skipEmpty: true, contentFields: PM_CONTENT_FIELDS, defaultValues: PM_DEFAULT_VALUES }
  );
  assert.deepEqual(missing, []);
});

test('新建保养 skipEmpty：半填行保留原行号报错，不波及后续空白行', () => {
  const rows = [];
  for (let i = 1; i <= 100; i++) {
    rows.push(makeBlankPmRow('自动缠绕线-' + String(i).padStart(2, '0')));
  }
  rows[11] = Object.assign(makeFilledPmRow('自动缠绕线-12'), { 'Line Status': '' });
  rows[26] = Object.assign(makeBlankPmRow('自动缠绕线-27'), { Section: '对中机构' });

  const missing = api.tasklistMissingFields_(
    rows,
    PM_REQUIRED_FIELDS,
    { field: 'PdM?', fields: ['Unit', 'Component', 'Logic', 'TagName'] },
    { skipEmpty: true, contentFields: PM_CONTENT_FIELDS, defaultValues: PM_DEFAULT_VALUES }
  );
  assert.equal(missing.length, 2);
  assert.equal(missing[0].index, 12);
  assert.deepEqual(missing[0].missing, ['Line Status']);
  assert.equal(missing[1].index, 27);
  assert.ok(missing[1].missing.includes('Function'));
  assert.ok(missing[1].missing.includes('Line Status'));
  assert.ok(missing[1].missing.includes('Resource'));
});

test('新建点检 skipEmpty：部分填写通过，漏填项保留原行号精准拦截', () => {
  const rows = Array.from({ length: 100 }, (_, idx) => (idx < 5 ? makeFilledInRow() : makeBlankInRow()));
  assert.deepEqual(
    api.tasklistMissingFields_(rows, IN_CONTENT_FIELDS, null, { skipEmpty: true, contentFields: IN_CONTENT_FIELDS }),
    []
  );

  rows[2].Frequency = '';
  const missing = api.tasklistMissingFields_(rows, IN_CONTENT_FIELDS, null, { skipEmpty: true, contentFields: IN_CONTENT_FIELDS });
  assert.equal(missing.length, 1);
  assert.equal(missing[0].index, 3);
  assert.deepEqual(missing[0].missing, ['Frequency']);
});

test('保养与点检新建页源码回归检查', () => {
  const pmJs = fs.readFileSync('Tasklist_Create_JS.html', 'utf8');
  assert.ok(!pmJs.includes('$("#Strategy").val()'), 'Tasklist_Create_JS must not overwrite row Strategy via #Strategy');
  assert.ok(!pmJs.includes('id="Strategy"'), 'Tasklist_Create_JS must not emit duplicate id="Strategy"');
  assert.ok(pmJs.includes('strategy-select'), 'Tasklist_Create_JS must bind strategy-select');
  assert.ok(pmJs.includes('skipEmpty: true'), 'Tasklist_Create_JS must pass skipEmpty: true');
  assert.ok(pmJs.includes('请至少填写一条保养任务后再提交'), 'Tasklist_Create_JS must guard empty submission');

  const inJs = fs.readFileSync('Inspection_Create_JS.html', 'utf8');
  assert.ok(!inJs.includes('$("#LineStatus").val()'));
  assert.ok(!inJs.includes('$("#Frequency").val()'));
  assert.ok(!inJs.includes('$("#Resource").val()'));
  assert.ok(!inJs.includes('id="LineStatus"'));
  assert.ok(!inJs.includes('id="Frequency"'));
  assert.ok(!inJs.includes('id ="Resource"') && !inJs.includes('id="Resource"'));
  assert.ok(inJs.includes('.status-select'));
  assert.ok(inJs.includes('.frequency-select'));
  assert.ok(inJs.includes('.resource-select'));
  assert.ok(inJs.includes('skipEmpty: true'));
  assert.ok(inJs.includes('请至少填写一条点检任务后再提交'));
});

test('保养与点检新建页工序下拉均包含 IM/PK/TF/WH', () => {
  ['Tasklist_Create.html', 'Inspection_Create.html'].forEach((file) => {
    const html = fs.readFileSync(file, 'utf8');
    const match = html.match(/<select[^>]*id="process"[\s\S]*?<\/select>/);
    assert.ok(match, file + ' missing #process select');
    ['IM', 'PK', 'TF', 'WH'].forEach((proc) => {
      assert.ok(match[0].includes(`<option value="${proc}">${proc}</option>`), `${file} missing ${proc}`);
    });
  });
});
