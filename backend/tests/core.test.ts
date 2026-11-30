import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateOutstandingBalance, calculateTotalEarned } from '../src/services/calculations';
import { parseVoiceInput } from '../src/services/voiceParser';

test('parses an English work entry and its advance without treating the advance as overtime', () => {
  const result = parseVoiceInput('I worked today for 8 hours. My daily wage is 800 rupees. I received 300 rupees as an advance.');
  assert.equal(result.type, 'work_log');
  if (result.type !== 'work_log') return;
  assert.equal(result.data.hoursWorked, 8);
  assert.equal(result.data.dailyWage, 800);
  assert.equal(result.data.advanceAmount, 300);
  assert.equal(result.data.overtimeHours, undefined);
});

test('parses Hindi work entries and pending wage queries', () => {
  const work = parseVoiceInput('आज 8 घंटे काम किया, 800 रुपये मज़दूरी और 300 रुपये एडवांस मिला');
  assert.equal(work.type, 'work_log');
  if (work.type === 'work_log') {
    assert.equal(work.data.hoursWorked, 8);
    assert.equal(work.data.dailyWage, 800);
    assert.equal(work.data.advanceAmount, 300);
  }
  const query = parseVoiceInput('कितना पैसा बाकी है?');
  assert.equal(query.type, 'query');
  if (query.type === 'query') assert.equal(query.queryType, 'pending_amount');
  const earningsQuery = parseVoiceInput('How much have I earned this month?');
  assert.equal(earningsQuery.type, 'query');
  if (earningsQuery.type === 'query') {
    assert.equal(earningsQuery.queryType, 'earned_amount');
    assert.equal(earningsQuery.timeframe, 'this_month');
  }
  const receiptsQuery = parseVoiceInput('How much money have I received?');
  assert.equal(receiptsQuery.type, 'query');
  if (receiptsQuery.type === 'query') assert.equal(receiptsQuery.queryType, 'payments_received');
});

test('parses a mixed Hindi and English work entry', () => {
  const result = parseVoiceInput('Maine aaj 8 ghante kaam kiya, 500 rupay daily');
  assert.equal(result.type, 'work_log');
  if (result.type === 'work_log') {
    assert.equal(result.data.hoursWorked, 8);
    assert.equal(result.data.dailyWage, 500);
  }
});

test('parses Devanagari digits in Hindi work entries', () => {
  const result = parseVoiceInput('आज ८ घंटे काम किया, ८०० रुपये मज़दूरी');
  assert.equal(result.type, 'work_log');
  if (result.type === 'work_log') {
    assert.equal(result.data.hoursWorked, 8);
    assert.equal(result.data.dailyWage, 800);
  }
});

test('calculates earned wages and subtracts each receipt only once', () => {
  assert.equal(calculateTotalEarned(8, 800, 2, 100).toString(), '1000');
  // Advance is a payment record, so it is included in receipts exactly once.
  assert.equal(calculateOutstandingBalance(1000, 300).toString(), '700');
});
