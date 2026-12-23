{{flutter_js}}
{{flutter_build_config}}

// For a letter that none of its fonts has, an emoji for example, Flutter loads another font from Google, and it has no switch
// for that. An address that holds nothing keeps it here, and is not tried again. The letter stays a small box.
_flutter.loader.load({ config: { fontFallbackBaseUrl: 'data:,' } });
