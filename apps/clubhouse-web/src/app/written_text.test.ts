import {TestBed} from '@angular/core/testing';
import {describe, expect, it} from 'vitest';
import {WrittenText} from './written_text.js';

describe('WrittenText', () => {
  it.each([
    '<script>window.ran = true</script>',
    '<img src=x onerror="window.ran = true">',
    '<a href="javascript:window.ran = true">Read this</a>',
    '</p></div><iframe srcdoc="<b>x</b>"></iframe>',
    '{{ constructor.constructor("window.ran = true")() }}',
  ])('shows %s as plain text set apart', written => {
    // Arrange
    const fixture = TestBed.createComponent(WrittenText);
    fixture.componentRef.setInput('text', written);

    // Act
    fixture.detectChanges();

    // Assert
    const shown = fixture.nativeElement as HTMLElement;
    expect(shown.querySelector('blockquote')?.textContent).toBe(written);
    expect(shown.querySelectorAll('script, img, a, iframe')).toHaveLength(0);
    expect(shown.textContent).toContain('written by the agent or developer');
    expect('ran' in window).toBe(false);
  });

  it('says in its caption that the agent or developer wrote the text, where it is not told who did', () => {
    // Arrange
    const fixture = TestBed.createComponent(WrittenText);
    fixture.componentRef.setInput('text', 'Ship the till.');

    // Act
    fixture.detectChanges();

    // Assert
    const shown = fixture.nativeElement as HTMLElement;
    expect(shown.querySelector('figcaption')?.textContent.trim()).toBe(
      'written by the agent or developer'
    );
  });

  it('says in its caption who wrote the text, where it is told', () => {
    // Arrange
    const fixture = TestBed.createComponent(WrittenText);
    fixture.componentRef.setInput('text', 'It adds wrongly.');
    fixture.componentRef.setInput('writer', 'an editor of the ticket');

    // Act
    fixture.detectChanges();

    // Assert
    const shown = fixture.nativeElement as HTMLElement;
    expect(shown.querySelector('figcaption')?.textContent.trim()).toBe(
      'written by an editor of the ticket'
    );
    expect(shown.querySelector('blockquote')?.textContent).toBe(
      'It adds wrongly.'
    );
  });
});
