/**
 * All MUI icons, about a third of the whole page. Only for `import('./allIcons')` in pluginLoader.ts: a static import
 * would bring them back into the main bundle. The import of the package itself cannot be used there, as the main
 * bundle imports single icons from the same module.
 */
export * from '@mui/icons-material';
