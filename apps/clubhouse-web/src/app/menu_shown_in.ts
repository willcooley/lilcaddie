import {OverlayContainer} from '@angular/cdk/overlay';
import {Directive, ElementRef, inject, Injectable, input} from '@angular/core';

/**
 * Puts what a menu shows at the start of the landmark `MenuShownIn` gives, where Material would put it at the end of
 * the document, outside every landmark. Where it gives none, it is left where Material put it.
 */
@Injectable()
class OverlayInLandmark extends OverlayContainer {
  private readonly shownIn = inject(MenuShownIn);

  override getContainerElement(): HTMLElement {
    const container = super.getContainerElement();
    const landmark = this.shownIn.shownIn();
    if (landmark !== null && container.parentElement !== landmark) {
      landmark.prepend(container);
    }
    return container;
  }
}

/**
 * Shows the menu of the button it is put on in the landmark it names, or, where it names none, in the `main` the
 * button sits in.
 */
@Directive({
  selector: '[clubhouseMenuShownIn]',
  providers: [{provide: OverlayContainer, useClass: OverlayInLandmark}],
})
export class MenuShownIn {
  // The attribute put on with no value gives the empty text.
  readonly landmark = input<HTMLElement | undefined, HTMLElement | ''>(
    undefined,
    {
      alias: 'clubhouseMenuShownIn',
      transform: given => (given === '' ? undefined : given),
    }
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Where the menu is shown: found when it opens, since the button is not yet in the document when made. */
  shownIn(): HTMLElement | null {
    return this.landmark() ?? this.host.nativeElement.closest('main');
  }
}
