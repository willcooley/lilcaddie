import {ChangeDetectionStrategy, Component} from '@angular/core';

@Component({
  selector: 'clubhouse-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<main><h1>{{ product }}</h1></main>',
})
export class App {
  protected readonly product = 'Clubhouse';
}
