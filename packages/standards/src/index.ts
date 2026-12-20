import asvs500 from './library/catalogues/asvs-5.0.0.json' with {type: 'json'};
import angularBinding from './library/bindings/angular.json' with {type: 'json'};
import aspnetCoreBinding from './library/bindings/aspnet-core.json' with {type: 'json'};
import axumBinding from './library/bindings/axum.json' with {type: 'json'};
import clapBinding from './library/bindings/clap.json' with {type: 'json'};
import cli11Binding from './library/bindings/cli11.json' with {type: 'json'};
import cobraBinding from './library/bindings/cobra.json' with {type: 'json'};
import commanderBinding from './library/bindings/commander.json' with {type: 'json'};
import djangoBinding from './library/bindings/django.json' with {type: 'json'};
import expressBinding from './library/bindings/express.json' with {type: 'json'};
import fastapiBinding from './library/bindings/fastapi.json' with {type: 'json'};
import goHttpBinding from './library/bindings/go-http.json' with {type: 'json'};
import ionicBinding from './library/bindings/ionic.json' with {type: 'json'};
import nestjsBinding from './library/bindings/nestjs.json' with {type: 'json'};
import picocliBinding from './library/bindings/picocli.json' with {type: 'json'};
import quarkusBinding from './library/bindings/quarkus.json' with {type: 'json'};
import reactBinding from './library/bindings/react.json' with {type: 'json'};
import springBootBinding from './library/bindings/spring-boot.json' with {type: 'json'};
import systemCommandlineBinding from './library/bindings/system-commandline.json' with {type: 'json'};
import typerBinding from './library/bindings/typer.json' with {type: 'json'};
import vueBinding from './library/bindings/vue.json' with {type: 'json'};
import capabilities from './library/capabilities.json' with {type: 'json'};
import concepts from './library/concepts.json' with {type: 'json'};
import controls from './library/controls.json' with {type: 'json'};
import crosswalk from './library/crosswalk.json' with {type: 'json'};
import interfaces from './library/interfaces.json' with {type: 'json'};
import library from './library/library.json' with {type: 'json'};
import packs from './library/packs.json' with {type: 'json'};
import patterns from './library/patterns.json' with {type: 'json'};

export {
  ADAPTER_LANGUAGES,
  adapterTemplate,
  type AdapterLanguage,
} from './adapters.js';

/**
 * The library as it ships, one object. It is data from files, so it is handed over as `unknown`: whoever reads it
 * parses it (`@lilcaddie/core`'s `parseLibrary`), and nothing here claims a shape for it.
 */
export const LIBRARY_SOURCE: unknown = {
  ...library,
  controls,
  crosswalk,
  packs,
  patterns,
  concepts,
  capabilities,
  interfaces,
  catalogues: {'asvs-5.0.0': asvs500},
};

/** Bindings written for 20 frameworks, as examples for the bind phase to start from. Never counted as a project's own. */
export const EXAMPLE_BINDINGS: Readonly<Record<string, unknown>> = {
  angular: angularBinding,
  'aspnet-core': aspnetCoreBinding,
  axum: axumBinding,
  clap: clapBinding,
  cli11: cli11Binding,
  cobra: cobraBinding,
  commander: commanderBinding,
  django: djangoBinding,
  express: expressBinding,
  fastapi: fastapiBinding,
  'go-http': goHttpBinding,
  ionic: ionicBinding,
  nestjs: nestjsBinding,
  picocli: picocliBinding,
  quarkus: quarkusBinding,
  react: reactBinding,
  'spring-boot': springBootBinding,
  'system-commandline': systemCommandlineBinding,
  typer: typerBinding,
  vue: vueBinding,
};
