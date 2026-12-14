<?php

return [

    /*
    | The web counter runs in a browser on another address, so the browser asks the API for permission first.
    | Only the shop's own web addresses are allowed, never "*": set WEB_ORIGINS to a comma-separated list
    | (for example https://app.example.com). The default is the local development server. Phones are not
    | browsers and are not affected. Login is by bearer token, not cookies, so credentials stay off.
    */
    'paths' => ['api/*'],

    'allowed_methods' => ['GET', 'POST', 'DELETE', 'OPTIONS'],

    'allowed_origins' => array_values(array_filter(array_map('trim', explode(',', (string) env('WEB_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173'))))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['Authorization', 'Content-Type', 'Accept', 'X-Business-Id'],

    'exposed_headers' => [],

    'max_age' => 600,

    'supports_credentials' => false,

];
