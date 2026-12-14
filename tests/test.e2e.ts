import { $, browser, expect } from '@wdio/globals';
import { Key } from 'webdriverio';

function getPropInput(label: string, inputTagName = 'textarea') {
  return $(`span=${label}`).parentElement().parentElement().$(inputTagName);
}

async function setPropInput(label: string, value: string, inputTagName = 'textarea') {
  const input = getPropInput(label, inputTagName);
  // focus and select via JS: Storybook 11's floating Save/Reset bar can intercept real clicks on lower controls
  await browser.execute((el) => {
    (el as HTMLTextAreaElement).focus();
    (el as HTMLTextAreaElement).select();
  }, await input);
  await browser.keys([Key.Backspace]);
  await input.setValue(value);
}

describe('StencilJS Storybook', () => {
  before(async () => {
    await browser.url(`/?path=/story/mycomponent--primary`);

    /**
     * not ideal but this guarantees that we switch to the right frame
     */
    await browser.pause(3000);
  });

  afterEach(async () => {
    await browser.switchFrame(null);
  });

  it('should render the component', async () => {
    await browser.switchFrame(() => Boolean(document.querySelector('my-component')));

    await expect($('my-component')).toBeExisting();
    await expect($('my-component')).toMatchSnapshot();
  });

  it('update the component when I update the props', async () => {
    await setPropInput('first', 'Jane');
    await setPropInput('middle', 'Doe');
    await setPropInput('last', 'Smith');

    await browser.switchFrame(() => Boolean(document.querySelector('my-component')));
    await expect($('my-component')).toMatchSnapshot();
  });

  it('should render the component with slots as strings', async () => {
    await browser.url(`/?path=/story/myslotted--strings`);
    await browser.pause(3000);
    await browser.switchFrame(() => Boolean(document.querySelector('my-slotted')));

    await expect($('my-slotted')).toBeExisting();
    await expect($('my-slotted')).toMatchSnapshot();
  });

  it('should render the component with slots as elements', async () => {
    await browser.url(`/?path=/story/myslotted--elements`);
    await browser.pause(3000);
    await browser.switchFrame(() => Boolean(document.querySelector('my-slotted')));

    await expect($('my-slotted')).toBeExisting();
    await expect($('my-slotted')).toMatchSnapshot();
  });

  it('should render the component with slots as fragments', async () => {
    await browser.url(`/?path=/story/myslotted--fragments`);
    await browser.pause(3000);
    await browser.switchFrame(() => Boolean(document.querySelector('my-slotted')));

    await expect($('my-slotted')).toBeExisting();
    await expect($('my-slotted')).toMatchSnapshot();
  });

  it('should render a CSF Factories story (definePreview)', async () => {
    await browser.url(`/?path=/story/mycomponentfactory--primary`);
    await browser.pause(3000);
    await browser.switchFrame(() => Boolean(document.querySelector('my-component')));

    await expect($('my-component')).toBeExisting();
    expect(await $('my-component').getHTML()).toContain('John Michael Doe');
  });

  it('keeps the Code panel in sync with the controls and the slots', async () => {
    const codePanel = () =>
      browser.execute(() => [...document.querySelectorAll('pre')].map((e) => e.textContent).join('\n'));
    const openTab = (name: string) =>
      browser.execute(
        (n) => [...document.querySelectorAll('[role=tab]')].find((e) => e.textContent?.trim() === n)?.click(),
        name,
      );

    await browser.url(`/?path=/story/myslotted--strings`);
    await browser.pause(3000);
    await openTab('Code');
    await browser.pause(1000);
    await expect(await codePanel()).toContain('<span slot="another">');

    await browser.url(`/?path=/story/mycomponent--primary`);
    await browser.pause(3000);
    await openTab('Controls');
    await setPropInput('first', 'Zed');
    await openTab('Code');
    await browser.pause(1000);
    await expect(await codePanel()).toContain('first="Zed"');
  });
});
