import {CODE_LANGUAGES, type CodeLanguage} from '../store/schema.js';

export interface LanguageSpec {
  readonly grammar: string;
  readonly extensions: readonly string[];
  readonly query: string | null;
}

const BY_NAME = '(identifier) @_object';
const BY_NAME_OR_AS_MEMBER = `[
  ${BY_NAME}
  (member_expression property: (property_identifier) @_object)]`;

/** A call, awaited or not, of one of these methods of these objects, whose first argument is the path of a module. */
function moduleLoadedBy(
  object: string,
  objects: readonly string[],
  methods: readonly string[]
): string {
  const anyOf = (names: readonly string[]): string =>
    names.map(name => `"${name}"`).join(' ');
  return `
((call_expression
  function: [
    (member_expression
      object: ${object}
      property: (property_identifier) @_method)
    (await_expression
      (member_expression
        object: ${object}
        property: (property_identifier) @_method))]
  arguments: (arguments
    . [
      (string (string_fragment) @ref.imports)
      (template_string . (string_fragment) @ref.imports .)]))
  (#any-of? @_object ${anyOf(objects)})
  (#any-of? @_method ${anyOf(methods)}))
`;
}

const ECMASCRIPT_QUERY = `
(function_declaration name: (identifier) @name) @def.function
(generator_function_declaration name: (identifier) @name) @def.function
(method_definition name: (property_identifier) @name) @def.method
(lexical_declaration
  (variable_declarator
    name: (identifier) @name
    value: [(arrow_function) (function_expression)])) @def.function
(program (lexical_declaration (variable_declarator name: (identifier) @name)) @def.variable)
(program
  (export_statement
    declaration: (lexical_declaration
      (variable_declarator name: (identifier) @name))) @def.variable)

(import_statement source: (string (string_fragment) @ref.imports))
(export_statement source: (string (string_fragment) @ref.imports))
(call_expression
  function: (import)
  arguments: (arguments [
    (string (string_fragment) @ref.imports)
    (template_string . (string_fragment) @ref.imports .)]))
((call_expression
  function: (identifier) @_function
  arguments: (arguments [
    (string (string_fragment) @ref.imports)
    (template_string . (string_fragment) @ref.imports .)]))
  (#eq? @_function "require"))

((new_expression
  constructor: (identifier) @_class
  arguments: (arguments
    . [
      (string (string_fragment) @url)
      (template_string . (string_fragment) @url .)]
    . (member_expression) @_base))
  (#eq? @_class "URL")
  (#eq? @_base "import.meta.url")
  (#match? @url "[.][cm]?[jt]sx?([?#]|$)"))
${moduleLoadedBy(
  BY_NAME,
  ['jest', 'vi'],
  [
    'mock',
    'doMock',
    'unstable_mockModule',
    'createMockFromModule',
    'requireActual',
    'requireMock',
    'importActual',
    'importMock',
  ]
)}
${moduleLoadedBy(BY_NAME_OR_AS_MEMBER, ['mock'], ['module'])}
((program (comment) @reference)
  (#match? @reference "^///.*<reference"))

((variable_declarator
  name: (identifier) @alias
  value: (call_expression function: (identifier) @_function))
  (#eq? @_function "require"))

(call_expression function: (identifier) @ref.calls)
(call_expression
  function: (member_expression property: (property_identifier) @ref.calls))
(new_expression constructor: (identifier) @ref.calls)
`;

const TYPESCRIPT_QUERY = `${ECMASCRIPT_QUERY}
(import_require_clause source: (string (string_fragment) @ref.imports))

(class_declaration name: (type_identifier) @name) @def.class
(abstract_class_declaration name: (type_identifier) @name) @def.class
(interface_declaration name: (type_identifier) @name) @def.interface
(enum_declaration name: (identifier) @name) @def.enum
(type_alias_declaration name: (type_identifier) @name) @def.type

(extends_clause value: (identifier) @ref.inherits)
(implements_clause (type_identifier) @ref.inherits)
(implements_clause (generic_type name: (type_identifier) @ref.inherits))
(extends_type_clause (type_identifier) @ref.inherits)
(extends_type_clause (generic_type name: (type_identifier) @ref.inherits))
`;

const JAVASCRIPT_QUERY = `${ECMASCRIPT_QUERY}
(class_declaration name: (identifier) @name) @def.class
(class_heritage (identifier) @ref.inherits)
`;

const JAVA_QUERY = `
(package_declaration [(scoped_identifier) (identifier)] @name) @def.namespace
(class_declaration name: (identifier) @name) @def.class
(record_declaration name: (identifier) @name) @def.class
(interface_declaration name: (identifier) @name) @def.interface
(annotation_type_declaration name: (identifier) @name) @def.interface
(enum_declaration name: (identifier) @name) @def.enum
(method_declaration name: (identifier) @name) @def.method
(constructor_declaration name: (identifier) @name) @def.method

(import_declaration [(scoped_identifier) (identifier)] @ref.imports)

(superclass (type_identifier) @ref.inherits)
(superclass (generic_type (type_identifier) @ref.inherits))
(super_interfaces (type_list (type_identifier) @ref.inherits))
(super_interfaces (type_list (generic_type (type_identifier) @ref.inherits)))
(extends_interfaces (type_list (type_identifier) @ref.inherits))
(extends_interfaces (type_list (generic_type (type_identifier) @ref.inherits)))

(method_invocation name: (identifier) @ref.calls)
(object_creation_expression type: (type_identifier) @ref.calls)
`;

const KOTLIN_QUERY = `
(package_header (identifier) @name) @def.namespace
(class_declaration "interface" (type_identifier) @name) @def.interface
(class_declaration (type_identifier) @name (enum_class_body)) @def.enum
(class_declaration "class" (type_identifier) @name) @def.class
(object_declaration (type_identifier) @name) @def.class
(type_alias (type_identifier) @name) @def.type
(class_body (function_declaration (simple_identifier) @name) @def.method)
(function_declaration (simple_identifier) @name) @def.function
(source_file
  (property_declaration
    (variable_declaration (simple_identifier) @name)) @def.variable)

(import_header (identifier) @ref.imports . (wildcard_import)? @wildcard)

(delegation_specifier (user_type . (type_identifier) @ref.inherits))
(delegation_specifier
  (constructor_invocation (user_type . (type_identifier) @ref.inherits)))

(call_expression (simple_identifier) @ref.calls)
(call_expression
  (navigation_expression (navigation_suffix (simple_identifier) @ref.calls)))
`;

const CSHARP_QUERY = `
(class_declaration name: (identifier) @name) @def.class
(record_declaration name: (identifier) @name) @def.class
(interface_declaration name: (identifier) @name) @def.interface
(struct_declaration name: (identifier) @name) @def.struct
(enum_declaration name: (identifier) @name) @def.enum
(method_declaration name: (identifier) @name) @def.method
(constructor_declaration name: (identifier) @name) @def.method
(namespace_declaration name: (_) @name) @def.namespace
(file_scoped_namespace_declaration name: (_) @name) @def.namespace

(using_directive [(qualified_name) (identifier)] @ref.imports)

(base_list (identifier) @ref.inherits)
(base_list (generic_name (identifier) @ref.inherits))

(invocation_expression function: (identifier) @ref.calls)
(invocation_expression
  function: (member_access_expression name: (identifier) @ref.calls))
(object_creation_expression type: (identifier) @ref.calls)
`;

const RUST_QUERY = `
(struct_item name: (type_identifier) @name) @def.struct
(union_item name: (type_identifier) @name) @def.struct
(enum_item name: (type_identifier) @name) @def.enum
(trait_item name: (type_identifier) @name) @def.trait
(type_item name: (type_identifier) @name) @def.type
(function_item name: (identifier) @name) @def.function
(function_signature_item name: (identifier) @name) @def.function
(macro_definition name: (identifier) @name) @def.function
(const_item name: (identifier) @name) @def.variable
(static_item name: (identifier) @name) @def.variable
(mod_item name: (identifier) @name) @def.module

(use_declaration argument: (_) @ref.imports)
(mod_item name: (identifier) @ref.imports !body)

(impl_item trait: (type_identifier) @ref.inherits)
(impl_item trait: (generic_type type: (type_identifier) @ref.inherits))
(trait_bounds (type_identifier) @ref.inherits)

(call_expression function: (identifier) @ref.calls)
(call_expression
  function: (field_expression field: (field_identifier) @ref.calls))
(call_expression
  function: (scoped_identifier name: (identifier) @ref.calls))
(macro_invocation macro: (identifier) @ref.calls)
`;

const ZIG_QUERY = `
(function_declaration name: (identifier) @name) @def.function
(variable_declaration . (identifier) @name (struct_declaration)) @def.struct
(variable_declaration . (identifier) @name (union_declaration)) @def.struct
(variable_declaration . (identifier) @name (enum_declaration)) @def.enum
(source_file (variable_declaration . (identifier) @name) @def.variable)

((builtin_function
  (builtin_identifier) @_builtin
  (arguments (string (string_content) @ref.imports)))
  (#eq? @_builtin "@import"))
((variable_declaration
  . (identifier) @alias
  (builtin_function (builtin_identifier) @_builtin))
  (#eq? @_builtin "@import"))

(call_expression function: (identifier) @ref.calls)
(call_expression
  function: (field_expression member: (identifier) @ref.calls))
`;

const HTML_QUERY = `
((attribute
  (attribute_name) @_attribute
  (quoted_attribute_value (attribute_value) @name)) @def.element
  (#eq? @_attribute "id"))
((_
  (tag_name) @tag
  (attribute
    (attribute_name) @attribute
    [
      (attribute_value) @ref.imports
      (quoted_attribute_value (attribute_value) @ref.imports)]))
  (#any-of? @attribute "src" "href"))
(script_element (raw_text) @embed.javascript)
`;

const PYTHON_QUERY = `
(class_definition name: (identifier) @name) @def.class
(class_definition
  body: (block (function_definition name: (identifier) @name) @def.method))
(class_definition
  body: (block
    (decorated_definition
      definition: (function_definition name: (identifier) @name) @def.method)))
(function_definition name: (identifier) @name) @def.function
(module
  (expression_statement
    (assignment left: (identifier) @name)) @def.variable)

(import_statement name: (dotted_name) @ref.imports)
(import_statement name: (aliased_import name: (dotted_name) @ref.imports))
(import_from_statement module_name: (dotted_name) @ref.imports)
(import_from_statement module_name: (relative_import) @ref.imports)

(class_definition superclasses: (argument_list (identifier) @ref.inherits))
(class_definition
  superclasses: (argument_list (attribute attribute: (identifier) @ref.inherits)))

(call function: (identifier) @ref.calls)
(call function: (attribute attribute: (identifier) @ref.calls))
`;

const GO_QUERY = `
(package_clause (package_identifier) @name) @def.namespace
(function_declaration name: (identifier) @name) @def.function
(method_declaration name: (field_identifier) @name) @def.method
(type_declaration
  (type_spec name: (type_identifier) @name type: (struct_type))) @def.struct
(type_declaration
  (type_spec name: (type_identifier) @name type: (interface_type))) @def.interface
(type_declaration (type_alias name: (type_identifier) @name)) @def.type
(source_file (const_declaration (const_spec name: (identifier) @name)) @def.variable)
(source_file (var_declaration (var_spec name: (identifier) @name)) @def.variable)

(import_spec
  path: (interpreted_string_literal
    (interpreted_string_literal_content) @ref.imports))

(call_expression function: (identifier) @ref.calls)
(call_expression
  function: (selector_expression field: (field_identifier) @ref.calls))
`;

export const LANGUAGE_SPECS: Readonly<Record<CodeLanguage, LanguageSpec>> = {
  typescript: {
    grammar: 'tree-sitter-typescript.wasm',
    extensions: ['.ts', '.mts', '.cts'],
    query: TYPESCRIPT_QUERY,
  },
  tsx: {
    grammar: 'tree-sitter-tsx.wasm',
    extensions: ['.tsx'],
    query: TYPESCRIPT_QUERY,
  },
  javascript: {
    grammar: 'tree-sitter-javascript.wasm',
    extensions: ['.js', '.mjs', '.cjs', '.jsx'],
    query: JAVASCRIPT_QUERY,
  },
  java: {
    grammar: 'tree-sitter-java.wasm',
    extensions: ['.java'],
    query: JAVA_QUERY,
  },
  kotlin: {
    grammar: 'tree-sitter-kotlin.wasm',
    extensions: ['.kt', '.kts'],
    query: KOTLIN_QUERY,
  },
  csharp: {
    grammar: 'tree-sitter-c_sharp.wasm',
    extensions: ['.cs'],
    query: CSHARP_QUERY,
  },
  rust: {
    grammar: 'tree-sitter-rust.wasm',
    extensions: ['.rs'],
    query: RUST_QUERY,
  },
  zig: {
    grammar: 'tree-sitter-zig.wasm',
    extensions: ['.zig'],
    query: ZIG_QUERY,
  },
  html: {
    grammar: 'tree-sitter-html.wasm',
    extensions: ['.html', '.htm'],
    query: HTML_QUERY,
  },
  python: {
    grammar: 'tree-sitter-python.wasm',
    extensions: ['.py', '.pyi'],
    query: PYTHON_QUERY,
  },
  go: {
    grammar: 'tree-sitter-go.wasm',
    extensions: ['.go'],
    query: GO_QUERY,
  },
};

const BY_EXTENSION: ReadonlyMap<string, CodeLanguage> = new Map(
  CODE_LANGUAGES.flatMap(language =>
    LANGUAGE_SPECS[language].extensions.map(
      extension => [extension, language] as const
    )
  )
);

/** The files that can import source of a language above, and that the code map does not read. */
export const UNREAD_EXTENSIONS = [
  '.vue',
  '.svelte',
  '.astro',
  '.mdx',
  '.ipynb',
  '.groovy',
  '.scala',
] as const;
export type UnreadExtension = (typeof UNREAD_EXTENSIONS)[number];

function extensionOf(file: string): string {
  const dot = file.lastIndexOf('.');
  return dot <= file.lastIndexOf('/') ? '' : file.slice(dot).toLowerCase();
}

export function languageOf(file: string): CodeLanguage | null {
  return BY_EXTENSION.get(extensionOf(file)) ?? null;
}

export function unreadExtensionOf(file: string): UnreadExtension | null {
  const extension = extensionOf(file);
  return UNREAD_EXTENSIONS.find(unread => unread === extension) ?? null;
}
