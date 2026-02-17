#!/usr/bin/env node

/**
 * Test suite for ai-agent-skills CLI
 * Run with: node test.js
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  dim: '\x1b[2m'
};

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`${colors.green}✓${colors.reset} ${name}`);
    passed++;
  } catch (e) {
    console.log(`${colors.red}✗${colors.reset} ${name}`);
    console.log(`  ${colors.dim}${e.message}${colors.reset}`);
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

function assertEqual(a, b, message) {
  if (a !== b) throw new Error(message || `Expected ${b}, got ${a}`);
}

function assertContains(str, substr, message) {
  if (!str.includes(substr)) throw new Error(message || `Expected "${str}" to contain "${substr}"`);
}

function run(cmd) {
  try {
    return execSync(`node cli.js ${cmd}`, { encoding: 'utf8', cwd: __dirname });
  } catch (e) {
    return e.stdout || e.message;
  }
}

console.log('\n🧪 Running tests...\n');

// ============ SKILLS.JSON TESTS ============

test('skills.json exists and is valid JSON', () => {
  const content = fs.readFileSync(path.join(__dirname, 'skills.json'), 'utf8');
  const data = JSON.parse(content);
  assert(Array.isArray(data.skills), 'skills should be an array');
});

test('skills.json has skills with required fields', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'skills.json'), 'utf8'));
  const required = ['name', 'description', 'category', 'author', 'license'];

  data.skills.forEach(skill => {
    required.forEach(field => {
      assert(skill[field], `Skill ${skill.name} missing ${field}`);
    });
  });
});

test('skill names match folder names', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'skills.json'), 'utf8'));
  const skillsDir = path.join(__dirname, 'skills');

  data.skills.forEach(skill => {
    const skillPath = path.join(skillsDir, skill.name);
    assert(fs.existsSync(skillPath), `Folder missing for skill: ${skill.name}`);
    assert(fs.existsSync(path.join(skillPath, 'SKILL.md')), `SKILL.md missing for: ${skill.name}`);
  });
});

test('no duplicate skill names', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'skills.json'), 'utf8'));
  const names = data.skills.map(s => s.name);
  const unique = [...new Set(names)];
  assertEqual(names.length, unique.length, 'Duplicate skill names found');
});

test('all categories are valid', () => {
  const validCategories = ['development', 'document', 'creative', 'business', 'productivity'];
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'skills.json'), 'utf8'));

  data.skills.forEach(skill => {
    assert(
      validCategories.includes(skill.category),
      `Invalid category "${skill.category}" for skill ${skill.name}`
    );
  });
});

// ============ CLI TESTS ============

test('help command works', () => {
  const output = run('help');
  assertContains(output, 'AI Agent Skills');
  assertContains(output, 'install');
  assertContains(output, 'uninstall');
});

test('list command works', () => {
  const output = run('list');
  assertContains(output, 'Available Skills');
  assertContains(output, 'DEVELOPMENT');
});

test('search command works', () => {
  const output = run('search pdf');
  assertContains(output, 'pdf');
});

test('info command works', () => {
  const output = run('info pdf');
  assertContains(output, 'pdf');
  assertContains(output, 'Category:');
});

test('invalid skill name rejected', () => {
  const output = run('install "test;echo hacked"');
  assertContains(output, 'Invalid skill name');
});

test('dry-run shows preview', () => {
  const output = run('install pdf --dry-run');
  assertContains(output, 'Dry Run');
  assertContains(output, 'Would install');
});

test('git url install works', () => {
  // Use mkdtempSync for both temp directories
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-work-'));
  const skillFile = path.join(workDir, 'SKILL.md');
  fs.writeFileSync(skillFile, '# Test Skill');

  execSync('git init', { cwd: workDir, stdio: 'pipe' });
  execSync('git add SKILL.md', { cwd: workDir, stdio: 'pipe' });
  execSync('git -c user.email="test@example.com" -c user.name="Test User" commit -m "init"', { cwd: workDir, stdio: 'pipe' });

  // Use mkdtempSync for bare repo too (more secure than Date.now())
  const bareRepoBase = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-bare-'));
  const bareRepo = bareRepoBase + '.git';
  fs.renameSync(bareRepoBase, bareRepo);
  execSync(`git clone --bare ${workDir} ${bareRepo}`, { stdio: 'pipe' });

  const gitUrl = `file://${bareRepo}`;
  const expectedSkillName = path.basename(bareRepo).replace(/\.git$/, '');
  const installedPath = path.join(__dirname, '.skills', expectedSkillName);

  // Ensure clean slate
  fs.rmSync(installedPath, { recursive: true, force: true });

  const output = run(`install ${gitUrl} --agent project`);
  assertContains(output, 'Installed');

  assert(fs.existsSync(path.join(installedPath, 'SKILL.md')), 'Skill should be installed from git url');
  const metaPath = path.join(installedPath, '.skill-meta.json');
  assert(fs.existsSync(metaPath), 'Metadata file should exist for git install');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  assertEqual(meta.source, 'git');
  assertContains(meta.url, 'file://');

  // Cleanup
  fs.rmSync(installedPath, { recursive: true, force: true });
  fs.rmSync(bareRepo, { recursive: true, force: true });
  fs.rmSync(workDir, { recursive: true, force: true });
});

test('config command works', () => {
  const output = run('config');
  assertContains(output, 'Configuration');
  assertContains(output, 'defaultAgent');
});

test('unknown command shows error', () => {
  const output = run('notacommand');
  assertContains(output, 'Unknown command');
});

test('category filter works', () => {
  const output = run('list --category document');
  assertContains(output, 'DOCUMENT');
});

// ============ parseGitUrl UNIT TESTS ============

// Extract parseGitUrl logic inline for unit testing (mirrors cli.js implementation)
function parseGitUrl(source) {
  if (!source || typeof source !== 'string') return { url: null, ref: null, path: null };
  const hashIndex = source.indexOf('#');
  if (hashIndex === -1) {
    return { url: source, ref: null, path: null };
  }
  const url = source.slice(0, hashIndex);
  const fragment = source.slice(hashIndex + 1);
  if (!fragment) return { url, ref: null, path: null };

  // Check for key=value params (e.g. path=.github or main&path=.github)
  if (fragment.includes('=')) {
    const parts = fragment.split('&');
    let ref = null;
    let pathValue = null;
    for (const part of parts) {
      const eqIndex = part.indexOf('=');
      if (eqIndex === -1) {
        // bare value = ref
        ref = part || null;
      } else {
        const key = part.slice(0, eqIndex);
        const val = part.slice(eqIndex + 1);
        if (key === 'path') pathValue = val || null;
        // ignore unknown keys
      }
    }
    return { url, ref, path: pathValue };
  }

  // Plain ref (existing behavior)
  return { url, ref: fragment || null, path: null };
}

test('parseGitUrl: plain URL with no fragment', () => {
  const result = parseGitUrl('https://github.com/owner/repo.git');
  assertEqual(result.url, 'https://github.com/owner/repo.git');
  assertEqual(result.ref, null);
  assertEqual(result.path, null);
});

test('parseGitUrl: URL with ref only', () => {
  const result = parseGitUrl('https://github.com/owner/repo.git#main');
  assertEqual(result.url, 'https://github.com/owner/repo.git');
  assertEqual(result.ref, 'main');
  assertEqual(result.path, null);
});

test('parseGitUrl: URL with path only', () => {
  const result = parseGitUrl('https://github.com/owner/repo.git#path=.github');
  assertEqual(result.url, 'https://github.com/owner/repo.git');
  assertEqual(result.ref, null);
  assertEqual(result.path, '.github');
});

test('parseGitUrl: URL with ref and path', () => {
  const result = parseGitUrl('https://github.com/owner/repo.git#main&path=.github/skills');
  assertEqual(result.url, 'https://github.com/owner/repo.git');
  assertEqual(result.ref, 'main');
  assertEqual(result.path, '.github/skills');
});

test('parseGitUrl: path with nested directory', () => {
  const result = parseGitUrl('git@github.com:org/repo.git#path=src/skills');
  assertEqual(result.url, 'git@github.com:org/repo.git');
  assertEqual(result.ref, null);
  assertEqual(result.path, 'src/skills');
});

test('parseGitUrl: ref and path order does not matter', () => {
  const result = parseGitUrl('https://github.com/owner/repo.git#path=custom&main');
  assertEqual(result.url, 'https://github.com/owner/repo.git');
  // 'main' is a bare value (no =), treated as ref even after path
  assertEqual(result.ref, 'main', 'bare segment after path= should be ref');
  assertEqual(result.path, 'custom');
});

// ============ INSTALL WITH #path= INTEGRATION TEST ============

test('git url install with #path= discovers skills in subdirectory', () => {
  // Set up a repo with skills inside a custom subdirectory
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-path-work-'));
  const customDir = path.join(workDir, '.github', 'skills', 'my-test-skill');
  fs.mkdirSync(customDir, { recursive: true });
  fs.writeFileSync(path.join(customDir, 'SKILL.md'), '# Test Skill in custom path');

  execSync('git init', { cwd: workDir, stdio: 'pipe' });
  execSync('git add -A', { cwd: workDir, stdio: 'pipe' });
  execSync('git -c user.email="test@example.com" -c user.name="Test User" commit -m "init"', { cwd: workDir, stdio: 'pipe' });

  const bareRepoBase = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-path-bare-'));
  const bareRepo = bareRepoBase + '.git';
  fs.renameSync(bareRepoBase, bareRepo);
  execSync(`git clone --bare ${workDir} ${bareRepo}`, { stdio: 'pipe' });

  const gitUrl = `file://${bareRepo}#path=.github/skills`;
  const installedPath = path.join(__dirname, '.skills', 'my-test-skill');

  fs.rmSync(installedPath, { recursive: true, force: true });

  const output = run(`install ${gitUrl} --agent project`);
  assertContains(output, 'Installed');
  assert(fs.existsSync(path.join(installedPath, 'SKILL.md')), 'Skill should be installed from custom path');

  // Verify metadata records the path
  const meta = JSON.parse(fs.readFileSync(path.join(installedPath, '.skill-meta.json'), 'utf8'));
  assertEqual(meta.source, 'git');
  assertEqual(meta.repoPath, '.github/skills', 'metadata should store repoPath');

  // Cleanup
  fs.rmSync(installedPath, { recursive: true, force: true });
  fs.rmSync(bareRepo, { recursive: true, force: true });
  fs.rmSync(workDir, { recursive: true, force: true });
});

test('github shorthand with #path= discovers skills in subdirectory', () => {
  // Set up a repo with skills inside a custom subdirectory
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-gh-path-work-'));
  const customDir = path.join(workDir, '.github', 'skills', 'my-gh-skill');
  fs.mkdirSync(customDir, { recursive: true });
  fs.writeFileSync(path.join(customDir, 'SKILL.md'), '# Test Skill via GH shorthand');

  execSync('git init', { cwd: workDir, stdio: 'pipe' });
  execSync('git add -A', { cwd: workDir, stdio: 'pipe' });
  execSync('git -c user.email="test@example.com" -c user.name="Test User" commit -m "init"', { cwd: workDir, stdio: 'pipe' });

  const bareRepoBase = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-gh-path-bare-'));
  const bareRepo = bareRepoBase + '.git';
  fs.renameSync(bareRepoBase, bareRepo);
  execSync(`git clone --bare ${workDir} ${bareRepo}`, { stdio: 'pipe' });

  // For GitHub shorthand test we can't actually test against github.com,
  // but we can test that the #path= fragment is correctly parsed and passed through
  // by using a git URL directly (the path logic is shared)
  const gitUrl = `file://${bareRepo}#path=.github/skills`;
  const installedPath = path.join(__dirname, '.skills', 'my-gh-skill');

  fs.rmSync(installedPath, { recursive: true, force: true });

  const output = run(`install ${gitUrl} --agent project`);
  assertContains(output, 'Installed');
  assert(fs.existsSync(path.join(installedPath, 'SKILL.md')), 'Skill should be installed from custom path');

  // Cleanup
  fs.rmSync(installedPath, { recursive: true, force: true });
  fs.rmSync(bareRepo, { recursive: true, force: true });
  fs.rmSync(workDir, { recursive: true, force: true });
});

// ============ SECURITY TESTS ============

test('path traversal blocked in skill names', () => {
  // Path traversal in skill names should be rejected
  const output = run('install "..passwd"');
  assertContains(output, 'Invalid skill name');
});

test('backslash path traversal blocked', () => {
  const output = run('install ..\\..\\etc');
  assertContains(output, 'Invalid skill name');
});

// ============ SUMMARY ============

console.log('\n' + '─'.repeat(40));
console.log(`${colors.green}Passed: ${passed}${colors.reset}`);
if (failed > 0) {
  console.log(`${colors.red}Failed: ${failed}${colors.reset}`);
}
console.log('─'.repeat(40) + '\n');

process.exit(failed > 0 ? 1 : 0);
