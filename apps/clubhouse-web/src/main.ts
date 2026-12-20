import {bootstrapApplication} from '@angular/platform-browser';
import {App, appProviders} from './app/app.js';

await bootstrapApplication(App, {providers: [...appProviders]});
