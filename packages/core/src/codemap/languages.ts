/**
 * What the code map knows about each language: which files are written in
 * it, which grammar parses it, and the tree-sitter query that finds its
 * definitions and references.
 *
 * A query speaks to the extractor through capture names:
 *
 *   @def.<kind> + @name   a definition; <kind> is one of SYMBOL_KINDS
 *   @ref.<relation>       a reference; <relation> is one of CODE_RELATIONS,
 *                         and the captured text is the target
 *   @alias                a name that only stands for an import; if a pattern
 *                         also calls it a definition, it is not listed as one
 *   @embed.<language>     source in another language, extracted with its query
 *   @_anything            used only by a predicate; ignored
 *
 * To add a language: add it to CODE_LANGUAGES in `store/schema.ts`, give it an
 * entry here, add its grammar to `scripts/grammars.mjs`, and add a case to
 * `extract.test.ts`. A query that names a node type its grammar does not have
 * fails when the grammar is loaded, so the test catches a mistake.
 */
import {CODE_LANGUAGES, type CodeLanguage} from '../store/schema.js';

export interface LanguageSpec {
  /** The grammar's file name inside `grammars/`. */
  readonly grammar: string;
  /** File extensions, lowercase, with the dot. */
  readonly extensions: readonly string[];
  /** The query, or null for a language that is only recorded, never parsed. */
  readonly query: string | null;
}

/** Shared by JavaScript, TypeScript and TSX: the same node types in all three. */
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
  arguments: (arguments (string (string_fragment) @ref.imports)))
((call_expression
  function: (identifier) @_function
  arguments: (arguments (string (string_fragment) @ref.imports)))
  (#eq? @_function "require"))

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

// This grammar names no fields, so patterns go by position and by the
// keyword itself. A method also matches the function pattern and an enum the
// class one; the extractor keeps the more specific kind.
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

(import_header (identifier) @ref.imports)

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
((attribute
  (attribute_name) @_attribute
  (quoted_attribute_value (attribute_value) @ref.imports))
  (#any-of? @_attribute "src" "href"))
(script_element (raw_text) @embed.javascript)
`;

/** Every language the code map handles, keyed by its name in the store. */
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
};

const BY_EXTENSION: ReadonlyMap<string, CodeLanguage> = new Map(
  CODE_LANGUAGES.flatMap(language =>
    LANGUAGE_SPECS[language].extensions.map(
      extension => [extension, language] as const
    )
  )
);

/** The language of a file, from its extension, or null if it is not indexed. */
export function languageOf(file: string): CodeLanguage | null {
  const dot = file.lastIndexOf('.');
  if (dot < 0 || dot < file.lastIndexOf('/')) return null;
  return BY_EXTENSION.get(file.slice(dot).toLowerCase()) ?? null;
}
