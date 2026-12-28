<?php
declare(strict_types=1);

/**
 * REST API PHP 8+ com PDO MySQL — CRM FortMídia & Portal FortNews (cPanel / HomeHost)
 *
 * Recursos:
 * - Conexão PDO segura com prepared statements nativos (ATTR_EMULATE_PREPARES = false)
 * - Autenticação por Bearer Token armazenado como hash SHA-256 na tabela `user_sessions`
 * - Senhas armazenadas exclusivamente com password_hash (bcrypt)
 * - CORS restrito a fortmidia.com.br, fortnews.com.br e jornalfortnews.com.br
 * - CRUD completo no MySQL para contratos, leads, pipeline, matérias/pautas, financeiro,
 *   campanhas, outdoors, demandas cidadãs e usuários
 * - Rotina POST /api/sync/seed para popular dados iniciais com 1 clique
 * - Proxy /api/ai lendo GEMINI_API_KEY apenas no servidor
 */

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');

$configPath = __DIR__ . '/config.php';
$config = file_exists($configPath)
    ? require $configPath
    : require __DIR__ . '/config.example.php';

// ----------------------------------------------------------------------------
// 1. CORS Restrito (Sem wildcard em rotas autenticadas)
// ----------------------------------------------------------------------------
$allowedOrigins = $config['allowed_origins'] ?? [
    'https://fortmidia.com.br',
    'https://www.fortmidia.com.br',
    'https://fortnews.com.br',
    'https://www.fortnews.com.br',
    'https://jornalfortnews.com.br',
    'https://www.jornalfortnews.com.br',
];

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Credentials: true');
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, Accept, X-Requested-With, X-HTTP-Method-Override');
    header('Access-Control-Max-Age: 86400');
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ----------------------------------------------------------------------------
// 2. Utilitários de Resposta, Entrada, PDO & Introspecção Segura de Colunas
// ----------------------------------------------------------------------------
function jsonResponse(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getPdo(array $config): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $config['db_host'] ?? 'localhost',
        $config['db_port'] ?? '3306',
        $config['db_name'] ?? ''
    );

    try {
        $pdo = new PDO(
            $dsn,
            (string) ($config['db_user'] ?? ''),
            (string) ($config['db_pass'] ?? ''),
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
        return $pdo;
    } catch (Throwable) {
        jsonResponse(503, ['error' => 'Não foi possível conectar ao banco de dados MySQL.']);
    }
}

/**
 * Retorna os nomes de colunas disponíveis na tabela (whitelist contra SQL injection
 * e compatibilidade retroativa com bancos que ainda não rodaram os ALTER TABLE opcionais).
 */
function getTableColumns(PDO $pdo, string $table, bool $forceRefresh = false): array
{
    static $cache = [];
    if (!$forceRefresh && isset($cache[$table])) {
        return $cache[$table];
    }

    $allowedTables = [
        'users',
        'user_sessions',
        'news_pautas',
        'crm_leads',
        'crm_contracts',
        'crm_client_tasks',
        'financial_entries',
        'campaigns',
        'outdoor_points',
        'citizen_reports',
        'app_state_snapshots',
    ];
    if (!in_array($table, $allowedTables, true)) {
        return [];
    }

    try {
        $rows = $pdo->query('SHOW COLUMNS FROM `' . $table . '`')->fetchAll();
        $cols = [];
        foreach ($rows as $row) {
            if (isset($row['Field'])) {
                $cols[(string) $row['Field']] = true;
            }
        }
        $cache[$table] = $cols;
        return $cols;
    } catch (Throwable) {
        $cache[$table] = [];
        return [];
    }
}

function ensureUsersLoginNameColumn(PDO $pdo): array
{
    $cols = getTableColumns($pdo, 'users');
    if (isset($cols['login_name'])) {
        return $cols;
    }
    try {
        $pdo->exec('ALTER TABLE `users` ADD COLUMN `login_name` VARCHAR(80) DEFAULT NULL AFTER `name`');
        try {
            $pdo->exec('CREATE UNIQUE INDEX `idx_users_login_name` ON `users` (`login_name`)');
        } catch (Throwable) {
            // Índice já existente ou sem permissão de índice
        }
        return getTableColumns($pdo, 'users', true);
    } catch (Throwable) {
        return $cols;
    }
}

function ensureNewsPautasMediaColumns(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    try {
        $cols = getTableColumns($pdo, 'news_pautas');
        $altered = false;

        if (!isset($cols['image_url'])) {
            $pdo->exec('ALTER TABLE `news_pautas` ADD COLUMN `image_url` LONGTEXT DEFAULT NULL');
            $altered = true;
        }
        if (!isset($cols['media_type'])) {
            $pdo->exec("ALTER TABLE `news_pautas` ADD COLUMN `media_type` VARCHAR(24) NOT NULL DEFAULT 'image'");
            $altered = true;
        }
        if (!isset($cols['video_url'])) {
            $pdo->exec('ALTER TABLE `news_pautas` ADD COLUMN `video_url` LONGTEXT DEFAULT NULL');
            $altered = true;
        }

        $rows = $pdo->query("SHOW COLUMNS FROM `news_pautas` WHERE Field IN ('image_url', 'video_url')")->fetchAll();
        $needsModify = false;
        foreach ($rows as $row) {
            $type = strtolower((string) ($row['Type'] ?? ''));
            if ($type !== '' && !str_contains($type, 'longtext') && !str_contains($type, 'mediumtext')) {
                $needsModify = true;
            }
        }
        if ($needsModify) {
            $pdo->exec('ALTER TABLE `news_pautas` MODIFY COLUMN `image_url` LONGTEXT DEFAULT NULL, MODIFY COLUMN `video_url` LONGTEXT DEFAULT NULL');
            $altered = true;
        }

        if ($altered) {
            getTableColumns($pdo, 'news_pautas', true);
        }
    } catch (Throwable) {
        // Ignora caso o usuário do banco não possua privilégio ALTER TABLE
    }
}

function ensureUserSessionsTable(PDO $pdo): void
{
    if (getTableColumns($pdo, 'user_sessions') !== []) {
        return;
    }
    try {
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS `user_sessions` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                `user_id` VARCHAR(64) NOT NULL,
                `token_hash` CHAR(64) NOT NULL UNIQUE,
                `ip_address` VARCHAR(64) DEFAULT NULL,
                `user_agent` VARCHAR(255) DEFAULT NULL,
                `expires_at` DATETIME NOT NULL,
                `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                INDEX `idx_sessions_user` (`user_id`),
                INDEX `idx_sessions_expires` (`expires_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
        getTableColumns($pdo, 'user_sessions', true);
    } catch (Throwable) {
        // Ignora caso o usuário do banco não possua privilégio CREATE TABLE
    }
}

function ensureAppStateSnapshotsTable(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;
    try {
        if (getTableColumns($pdo, 'app_state_snapshots') === []) {
            $pdo->exec(
                'CREATE TABLE IF NOT EXISTS `app_state_snapshots` (
                    `snapshot_key` VARCHAR(64) NOT NULL PRIMARY KEY,
                    `payload_json` LONGTEXT NOT NULL,
                    `updated_by` VARCHAR(64) DEFAULT NULL,
                    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
            );
            getTableColumns($pdo, 'app_state_snapshots', true);
            return;
        }
        $rows = $pdo->query("SHOW COLUMNS FROM `app_state_snapshots` WHERE Field = 'payload_json'")->fetchAll();
        foreach ($rows as $row) {
            $type = strtolower((string) ($row['Type'] ?? ''));
            if ($type !== '' && !str_contains($type, 'longtext')) {
                $pdo->exec('ALTER TABLE `app_state_snapshots` MODIFY COLUMN `payload_json` LONGTEXT NOT NULL');
                getTableColumns($pdo, 'app_state_snapshots', true);
            }
        }
    } catch (Throwable) {
        // Ignora caso o usuário do banco não possua privilégio CREATE/ALTER TABLE
    }
}

function insertFilteredRow(PDO $pdo, string $table, array $data, bool $ignore = false): int
{
    $columns = getTableColumns($pdo, $table);
    if ($columns === []) {
        throw new RuntimeException("Tabela {$table} indisponível no banco MySQL.");
    }

    $fields = [];
    $placeholders = [];
    $params = [];

    foreach ($data as $col => $value) {
        if (!isset($columns[$col])) {
            continue;
        }
        $fields[] = '`' . $col . '`';
        $param = ':p_' . $col;
        $placeholders[] = $param;
        $params[$param] = $value;
    }

    if ($fields === []) {
        return 0;
    }

    $keyword = $ignore ? 'INSERT IGNORE INTO' : 'INSERT INTO';
    $sql = sprintf(
        '%s `%s` (%s) VALUES (%s)',
        $keyword,
        $table,
        implode(', ', $fields),
        implode(', ', $placeholders)
    );
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return $stmt->rowCount();
}

function updateFilteredRow(PDO $pdo, string $table, string $id, array $data): int
{
    $columns = getTableColumns($pdo, $table);
    if ($columns === []) {
        throw new RuntimeException("Tabela {$table} indisponível no banco MySQL.");
    }

    $sets = [];
    $params = [':where_id' => $id];

    foreach ($data as $col => $value) {
        if ($col === 'id' || !isset($columns[$col])) {
            continue;
        }
        $param = ':u_' . $col;
        $sets[] = '`' . $col . '` = ' . $param;
        $params[$param] = $value;
    }

    if ($sets === []) {
        return 0;
    }

    $sql = sprintf('UPDATE `%s` SET %s WHERE `id` = :where_id', $table, implode(', ', $sets));
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return $stmt->rowCount();
}

function isHttpsRequest(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    if (strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') {
        return true;
    }
    if (strtolower((string) ($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https') {
        return true;
    }
    if (str_contains(strtolower((string) ($_SERVER['HTTP_CF_VISITOR'] ?? '')), '"https"')) {
        return true;
    }
    return ((int) ($_SERVER['SERVER_PORT'] ?? 80)) === 443;
}

function setSessionCookie(string $rawToken, int $ttlSeconds): void
{
    $cookie = 'fortmidia_session=' . rawurlencode($rawToken)
        . '; Path=/; Max-Age=' . max(60, $ttlSeconds)
        . '; HttpOnly';
    if (isHttpsRequest()) {
        $cookie .= '; Secure; SameSite=None; Partitioned';
    } else {
        $cookie .= '; SameSite=Lax';
    }
    header('Set-Cookie: ' . $cookie, false);
}

function clearSessionCookie(): void
{
    $cookie = 'fortmidia_session=; Path=/; Max-Age=0; HttpOnly';
    if (isHttpsRequest()) {
        $cookie .= '; Secure; SameSite=None; Partitioned';
    } else {
        $cookie .= '; SameSite=Lax';
    }
    header('Set-Cookie: ' . $cookie, false);
}

function normalizeSimpleLogin(string $raw): string
{
    $s = trim($raw);
    if ($s === '') {
        return '';
    }
    $s = mb_strtolower($s, 'UTF-8');
    $map = [
        'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a',
        'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
        'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o',
        'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u',
        'ç' => 'c', 'ñ' => 'n',
    ];
    return strtr($s, $map);
}

function slugifyLoginName(string $raw): string
{
    $norm = normalizeSimpleLogin($raw);
    $slug = preg_replace('/[^a-z0-9._-]+/', '', $norm) ?? '';
    return trim($slug, '._-');
}

function extractBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        foreach ($headers as $key => $val) {
            if (strtolower((string) $key) === 'authorization') {
                $header = (string) $val;
                break;
            }
        }
    }
    if (preg_match('/^Bearer\s+([A-Za-z0-9._\-]{20,256})$/i', trim($header), $matches)) {
        return $matches[1];
    }
    return null;
}

function extractSessionToken(?bool &$fromCookie = null): ?string
{
    $bearer = extractBearerToken();
    if ($bearer !== null) {
        $fromCookie = false;
        return $bearer;
    }

    $cookieToken = trim((string) ($_COOKIE['fortmidia_session'] ?? ''));
    if ($cookieToken !== '' && preg_match('/^[A-Za-z0-9._\-]{20,256}$/', $cookieToken)) {
        $fromCookie = true;
        return $cookieToken;
    }

    $fromCookie = false;
    return null;
}

function verifyCookieCsrf(array $allowedOrigins): void
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }

    $requestedWith = strtolower(trim((string) ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '')));
    if ($requestedWith === 'xmlhttprequest') {
        return;
    }

    $origin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
    $host = strtolower(trim((string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? '')));
    if ($origin !== '') {
        $originHost = strtolower((string) parse_url($origin, PHP_URL_HOST));
        if (in_array($origin, $allowedOrigins, true) || ($host !== '' && $originHost === explode(':', $host)[0])) {
            return;
        }
    }

    jsonResponse(403, ['error' => 'Origem não autorizada para esta operação autenticada.']);
}

function getAuthenticatedUser(PDO $pdo, array $allowedOrigins = []): ?array
{
    $fromCookie = false;
    $token = extractSessionToken($fromCookie);
    if ($token === null) {
        return null;
    }

    if ($fromCookie) {
        verifyCookieCsrf($allowedOrigins);
    }

    $tokenHash = hash('sha256', $token);
    $cols = getTableColumns($pdo, 'users');
    $loginCol = isset($cols['login_name']) ? 'u.login_name,' : '';
    $stmt = $pdo->prepare(
        "SELECT u.id, u.name, {$loginCol} u.role, u.hierarchy_level, u.department, u.email, u.phone,
                u.avatar_url, u.bio, u.linked_client_name, u.allowed_modules_json,
                u.permissions_json, u.active
           FROM user_sessions s
           INNER JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = :token_hash
            AND s.expires_at > UTC_TIMESTAMP()
            AND u.active = 1
          LIMIT 1"
    );
    $stmt->execute([':token_hash' => $tokenHash]);
    $user = $stmt->fetch();
    if (!$user) {
        return null;
    }

    return formatUserRow($user);
}

function requireAuth(PDO $pdo): array
{
    global $allowedOrigins;
    $user = getAuthenticatedUser($pdo, $allowedOrigins);
    if ($user === null) {
        jsonResponse(401, ['error' => 'Autenticação obrigatória. Faça login novamente.']);
    }
    return $user;
}

function requireAdmin(PDO $pdo): array
{
    $user = requireAuth($pdo);
    if ((int) ($user['hierarchyLevel'] ?? 99) > 2) {
        jsonResponse(403, ['error' => 'Permissão insuficiente para esta operação administrativa.']);
    }
    return $user;
}

function requireSuperAdmin(
    PDO $pdo,
    string $errorMessage = 'Apenas o Super Admin pode criar usuários ou definir/alterar senhas de acesso.'
): array {
    $user = requireAuth($pdo);
    if ((int) ($user['hierarchyLevel'] ?? 99) !== 1) {
        jsonResponse(403, ['error' => $errorMessage]);
    }
    return $user;
}

// ----------------------------------------------------------------------------
// 3. Formatadores Canônicos (MySQL snake_case -> Frontend camelCase)
// ----------------------------------------------------------------------------
function decodeJsonField(mixed $raw, mixed $fallback): mixed
{
    if (is_array($raw)) {
        return $raw;
    }
    if (!is_string($raw) || trim($raw) === '') {
        return $fallback;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : $fallback;
}

function formatUserRow(array $row): array
{
    $email = (string) ($row['email'] ?? '');
    $derivedLogin = !empty($row['login_name'])
        ? (string) $row['login_name']
        : (str_contains($email, '@') ? explode('@', $email)[0] : slugifyLoginName((string) ($row['name'] ?? '')));

    return [
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'loginName' => $derivedLogin,
        'role' => (string) $row['role'],
        'hierarchyLevel' => (int) $row['hierarchy_level'],
        'department' => (string) $row['department'],
        'email' => $email,
        'phone' => (string) ($row['phone'] ?? ''),
        'avatarUrl' => (string) ($row['avatar_url'] ?? ''),
        'bio' => (string) ($row['bio'] ?? ''),
        'linkedClientName' => !empty($row['linked_client_name']) ? (string) $row['linked_client_name'] : null,
        'allowedModules' => decodeJsonField($row['allowed_modules_json'] ?? null, []),
        'permissions' => decodeJsonField($row['permissions_json'] ?? null, []),
        'active' => (bool) $row['active'],
    ];
}

function formatPautaRow(array $row): array
{
    $item = [
        'id' => (string) $row['id'],
        'title' => (string) ($row['title'] ?? ''),
        'city' => (string) ($row['city'] ?? 'Regional CIMBAJU'),
        'seal' => (string) ($row['seal'] ?? 'Geral'),
        'format' => (string) ($row['format'] ?? 'Portal 24/7'),
        'reporter' => (string) ($row['reporter'] ?? 'Redação FortNews'),
        'deadline' => (string) ($row['deadline'] ?? ''),
        'status' => (string) ($row['status'] ?? 'Apuração de Rua'),
        'approvalStatus' => (string) ($row['approval_status'] ?? 'Aguardando Redator-Chefe'),
        'summary' => (string) ($row['summary'] ?? ''),
        'body' => (string) ($row['body'] ?? ''),
        'imageUrl' => (string) ($row['image_url'] ?? ''),
        'mediaType' => (string) ($row['media_type'] ?? 'image'),
        'videoUrl' => !empty($row['video_url']) ? (string) $row['video_url'] : null,
        'sourceProtocol' => !empty($row['source_protocol']) ? (string) $row['source_protocol'] : null,
        'approvedBy' => !empty($row['approved_by']) ? (string) $row['approved_by'] : null,
        'publishedAt' => !empty($row['published_at']) ? (string) $row['published_at'] : null,
        'aiGenerated' => !empty($row['ai_generated']),
        'sourceUrls' => decodeJsonField($row['source_urls_json'] ?? null, []),
        'socialCreative' => decodeJsonField($row['social_creative_json'] ?? null, null),
    ];
    if (isset($row['internal_code']) && $row['internal_code'] !== null && $row['internal_code'] !== '') {
        $item['internalCode'] = (string) $row['internal_code'];
    }
    if (!empty($row['assigned_reporter_id'])) {
        $item['assignedReporterId'] = (string) $row['assigned_reporter_id'];
    }
    return $item;
}

function formatLeadRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'companyOrName' => (string) ($row['company_or_name'] ?? ''),
        'contact' => (string) ($row['contact'] ?? ''),
        'city' => (string) ($row['city'] ?? 'Franco da Rocha'),
        'quotaTitle' => (string) ($row['quota_title'] ?? ''),
        'notes' => (string) ($row['notes'] ?? ''),
        'status' => (string) ($row['status'] ?? 'Novo Lead'),
        'createdAt' => (string) ($row['created_at_label'] ?? $row['created_at'] ?? ''),
    ];
}

function formatContractRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'clientName' => (string) ($row['client'] ?? ''),
        'segment' => (string) ($row['segment'] ?? 'Comércio Local'),
        'pillar' => (string) ($row['pillar'] ?? 'Combo 360°'),
        'city' => (string) ($row['city'] ?? 'Franco da Rocha'),
        'planName' => (string) ($row['product'] ?? ''),
        'monthlyValue' => (float) ($row['monthly_value'] ?? 0),
        'origin' => (string) ($row['origin'] ?? 'Captação da Casa (100%)'),
        'oohPoint' => !empty($row['ooh_point']) ? (string) $row['ooh_point'] : null,
        'status' => (string) ($row['status'] ?? 'Ativo'),
        'startDate' => (string) ($row['start_date'] ?? ''),
        'endDate' => (string) ($row['end_date'] ?? ''),
        'impressionsEstimate' => (string) ($row['impressions_estimate'] ?? ''),
    ];
}

function formatTaskRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'accessCode' => (string) ($row['access_code'] ?? ''),
        'clientName' => (string) ($row['client_name'] ?? ''),
        'title' => (string) ($row['campaign_title'] ?? ''),
        'serviceType' => (string) ($row['service_type'] ?? 'Combo 360°'),
        'city' => (string) ($row['city'] ?? 'Franco da Rocha'),
        'stage' => (string) ($row['stage'] ?? 'Briefing & Material'),
        'priority' => (string) ($row['priority'] ?? 'Normal'),
        'dueDate' => (string) ($row['due_date'] ?? ''),
        'assigneeName' => (string) ($row['assignee'] ?? ''),
        'assigneeAvatar' => (string) ($row['assignee_avatar'] ?? ''),
        'description' => (string) ($row['client_notes'] ?? ''),
        'clientFeedback' => !empty($row['client_feedback']) ? (string) $row['client_feedback'] : null,
        'outdoorCode' => !empty($row['outdoor_code']) ? (string) $row['outdoor_code'] : null,
        'checklist' => decodeJsonField($row['checklist_json'] ?? null, []),
        'updatedAt' => (string) ($row['updated_at_label'] ?? $row['updated_at'] ?? ''),
    ];
}

function formatFinancialRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'type' => (string) ($row['type'] ?? 'Receita'),
        'description' => (string) ($row['description'] ?? ''),
        'counterpartyName' => (string) ($row['counterparty_name'] ?? $row['client_or_vendor'] ?? ''),
        'counterpartyRole' => (string) ($row['counterparty_role'] ?? 'Anunciante / Cliente'),
        'costCenter' => (string) ($row['cost_center'] ?? $row['category'] ?? 'Operações FortMídia'),
        'dueDate' => (string) ($row['due_date'] ?? ''),
        'amount' => (float) ($row['amount'] ?? 0),
        'status' => (string) ($row['status'] ?? 'Pendente'),
        'paymentMethod' => (string) ($row['payment_method'] ?? 'PIX'),
        'invoiceRef' => !empty($row['invoice_ref'] ?? $row['reference_code'] ?? null)
            ? (string) ($row['invoice_ref'] ?? $row['reference_code'])
            : null,
    ];
}

function formatCampaignRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'advertiser' => (string) ($row['advertiser'] ?? ''),
        'title' => (string) ($row['title'] ?? ''),
        'adType' => (string) ($row['ad_type'] ?? 'Patrocínio'),
        'city' => (string) ($row['city'] ?? 'Franco da Rocha'),
        'placementSpec' => (string) ($row['placement_spec'] ?? ''),
        'startDate' => (string) ($row['start_date'] ?? ''),
        'endDate' => (string) ($row['end_date'] ?? ''),
        'value' => (float) ($row['contract_value'] ?? 0),
        'status' => (string) ($row['status'] ?? 'Programada'),
        'artworkStatus' => (string) ($row['artwork_status'] ?? 'Aguardando Material'),
        'accountManager' => (string) ($row['account_manager'] ?? 'Comercial FortMídia'),
    ];
}

function formatOutdoorRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'code' => (string) ($row['code'] ?? ''),
        'title' => (string) ($row['location_name'] ?? ''),
        'address' => (string) ($row['address_reference'] ?? ''),
        'city' => (string) ($row['city'] ?? 'Franco da Rocha'),
        'lat' => (float) ($row['lat'] ?? -23.3219),
        'lng' => (float) ($row['lng'] ?? -46.7272),
        'dimensions' => (string) ($row['dimensions'] ?? '9,00m x 3,00m'),
        'lighting' => (string) ($row['lighting'] ?? 'Iluminado (Frontlight)'),
        'bimonthlyPrice' => (float) ($row['biweekly_rate'] ?? $row['monthly_rate'] ?? 1350),
        'availability' => (string) ($row['availability'] ?? 'Disponível'),
        'currentAdvertiser' => !empty($row['current_advertiser']) ? (string) $row['current_advertiser'] : null,
        'availableFrom' => !empty($row['occupied_until']) ? (string) $row['occupied_until'] : null,
        'notes' => !empty($row['notes']) ? (string) $row['notes'] : null,
    ];
}

function formatCitizenReportRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'protocol' => (string) ($row['protocol'] ?? ''),
        'citizenName' => (string) ($row['citizen_name'] ?? ''),
        'contact' => (string) ($row['contact'] ?? ''),
        'city' => (string) ($row['city'] ?? 'Franco da Rocha'),
        'neighborhood' => (string) ($row['neighborhood'] ?? ''),
        'category' => (string) ($row['category'] ?? 'Zeladoria & Infraestrutura'),
        'urgency' => (string) ($row['urgency'] ?? 'Normal'),
        'title' => (string) ($row['title'] ?? ''),
        'description' => (string) ($row['description'] ?? ''),
        'status' => (string) ($row['status'] ?? 'Aguardando Triagem'),
        'triageScore' => isset($row['triage_score']) && $row['triage_score'] !== null ? (int) $row['triage_score'] : null,
        'assignedEditor' => !empty($row['assigned_editor']) ? (string) $row['assigned_editor'] : null,
        'officialResponseNote' => !empty($row['official_response_note']) ? (string) $row['official_response_note'] : null,
        'responseAuthor' => !empty($row['response_author']) ? (string) $row['response_author'] : null,
        'responseSentAt' => !empty($row['response_sent_at']) ? (string) $row['response_sent_at'] : null,
        'forwardedAt' => !empty($row['forwarded_at']) ? (string) $row['forwarded_at'] : null,
        'forwardedTo' => !empty($row['forwarded_to']) ? (string) $row['forwarded_to'] : null,
        'createdAt' => (string) ($row['created_at_label'] ?? $row['created_at'] ?? ''),
    ];
}

// ----------------------------------------------------------------------------
// 4. Mapeadores de Payload (Frontend -> Colunas MySQL)
// ----------------------------------------------------------------------------
function buildContractDbRow(array $b, bool $isCreate = false): array
{
    $data = [];
    if ($isCreate) {
        $data['id'] = trim((string) ($b['id'] ?? ('ctr-' . time())));
        $data['client'] = trim((string) ($b['clientName'] ?? $b['client'] ?? ''));
        $data['segment'] = trim((string) ($b['segment'] ?? 'Comércio Local'));
        $data['pillar'] = trim((string) ($b['pillar'] ?? 'Combo 360°'));
        $data['city'] = trim((string) ($b['city'] ?? 'Franco da Rocha'));
        $data['product'] = trim((string) ($b['planName'] ?? $b['product'] ?? ''));
        $data['origin'] = trim((string) ($b['origin'] ?? 'Captação da Casa'));
        $data['owner_name'] = trim((string) ($b['ownerName'] ?? 'Comercial FortMídia'));
        $data['ooh_point'] = isset($b['oohPoint']) && $b['oohPoint'] !== '' ? (string) $b['oohPoint'] : null;
        $data['monthly_value'] = (float) ($b['monthlyValue'] ?? 0);
        $data['start_date'] = (string) ($b['startDate'] ?? '');
        $data['end_date'] = (string) ($b['endDate'] ?? '');
        $data['impressions_estimate'] = (string) ($b['impressionsEstimate'] ?? '');
        $data['status'] = trim((string) ($b['status'] ?? 'Ativo'));
        return $data;
    }

    if (array_key_exists('clientName', $b) || array_key_exists('client', $b)) {
        $data['client'] = trim((string) ($b['clientName'] ?? $b['client'] ?? ''));
    }
    if (array_key_exists('segment', $b)) {
        $data['segment'] = trim((string) $b['segment']);
    }
    if (array_key_exists('pillar', $b)) {
        $data['pillar'] = trim((string) $b['pillar']);
    }
    if (array_key_exists('city', $b)) {
        $data['city'] = trim((string) $b['city']);
    }
    if (array_key_exists('planName', $b) || array_key_exists('product', $b)) {
        $data['product'] = trim((string) ($b['planName'] ?? $b['product'] ?? ''));
    }
    if (array_key_exists('origin', $b)) {
        $data['origin'] = trim((string) $b['origin']);
    }
    if (array_key_exists('ownerName', $b)) {
        $data['owner_name'] = trim((string) $b['ownerName']);
    }
    if (array_key_exists('oohPoint', $b)) {
        $data['ooh_point'] = $b['oohPoint'] !== null && $b['oohPoint'] !== '' ? (string) $b['oohPoint'] : null;
    }
    if (array_key_exists('monthlyValue', $b)) {
        $data['monthly_value'] = (float) $b['monthlyValue'];
    }
    if (array_key_exists('startDate', $b)) {
        $data['start_date'] = (string) $b['startDate'];
    }
    if (array_key_exists('endDate', $b)) {
        $data['end_date'] = (string) $b['endDate'];
    }
    if (array_key_exists('impressionsEstimate', $b)) {
        $data['impressions_estimate'] = (string) $b['impressionsEstimate'];
    }
    if (array_key_exists('status', $b)) {
        $data['status'] = trim((string) $b['status']);
    }
    return $data;
}

function buildLeadDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        return [
            'id' => trim((string) ($b['id'] ?? ('lead-' . time()))),
            'company_or_name' => trim((string) ($b['companyOrName'] ?? '')),
            'contact' => trim((string) ($b['contact'] ?? '')),
            'city' => trim((string) ($b['city'] ?? 'Franco da Rocha')),
            'quota_title' => trim((string) ($b['quotaTitle'] ?? '')),
            'notes' => (string) ($b['notes'] ?? ''),
            'status' => trim((string) ($b['status'] ?? 'Novo Lead')),
            'created_at_label' => (string) ($b['createdAt'] ?? date('d/m/Y · H:i')),
        ];
    }

    $data = [];
    if (array_key_exists('companyOrName', $b)) $data['company_or_name'] = trim((string) $b['companyOrName']);
    if (array_key_exists('contact', $b)) $data['contact'] = trim((string) $b['contact']);
    if (array_key_exists('city', $b)) $data['city'] = trim((string) $b['city']);
    if (array_key_exists('quotaTitle', $b)) $data['quota_title'] = trim((string) $b['quotaTitle']);
    if (array_key_exists('notes', $b)) $data['notes'] = (string) $b['notes'];
    if (array_key_exists('status', $b)) $data['status'] = trim((string) $b['status']);
    if (array_key_exists('createdAt', $b)) $data['created_at_label'] = (string) $b['createdAt'];
    return $data;
}

function buildPautaDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        return [
            'id' => trim((string) ($b['id'] ?? ('pau-' . time()))),
            'internal_code' => !empty($b['internalCode']) ? (string) $b['internalCode'] : null,
            'title' => trim((string) ($b['title'] ?? 'Sem título')),
            'city' => trim((string) ($b['city'] ?? 'Regional CIMBAJU')),
            'seal' => trim((string) ($b['seal'] ?? 'Geral')),
            'format' => trim((string) ($b['format'] ?? 'Portal 24/7')),
            'reporter' => trim((string) ($b['reporter'] ?? 'Redação FortNews')),
            'assigned_reporter_id' => !empty($b['assignedReporterId']) ? (string) $b['assignedReporterId'] : null,
            'deadline' => (string) ($b['deadline'] ?? ''),
            'status' => trim((string) ($b['status'] ?? 'Apuração de Rua')),
            'approval_status' => trim((string) ($b['approvalStatus'] ?? 'Aguardando Redator-Chefe')),
            'summary' => (string) ($b['summary'] ?? ''),
            'body' => (string) ($b['body'] ?? ''),
            'image_url' => (string) ($b['imageUrl'] ?? ''),
            'media_type' => (string) ($b['mediaType'] ?? 'image'),
            'video_url' => !empty($b['videoUrl']) ? (string) $b['videoUrl'] : null,
            'source_protocol' => !empty($b['sourceProtocol']) ? (string) $b['sourceProtocol'] : null,
            'approved_by' => !empty($b['approvedBy']) ? (string) $b['approvedBy'] : null,
            'published_at' => !empty($b['publishedAt']) ? (string) $b['publishedAt'] : null,
            'ai_generated' => !empty($b['aiGenerated']) ? 1 : 0,
            'source_urls_json' => isset($b['sourceUrls']) ? json_encode($b['sourceUrls'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
            'social_creative_json' => isset($b['socialCreative']) ? json_encode($b['socialCreative'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
        ];
    }

    $data = [];
    if (array_key_exists('internalCode', $b)) $data['internal_code'] = !empty($b['internalCode']) ? (string) $b['internalCode'] : null;
    if (array_key_exists('title', $b)) $data['title'] = trim((string) $b['title']);
    if (array_key_exists('city', $b)) $data['city'] = trim((string) $b['city']);
    if (array_key_exists('seal', $b)) $data['seal'] = trim((string) $b['seal']);
    if (array_key_exists('format', $b)) $data['format'] = trim((string) $b['format']);
    if (array_key_exists('reporter', $b)) $data['reporter'] = trim((string) $b['reporter']);
    if (array_key_exists('assignedReporterId', $b)) $data['assigned_reporter_id'] = !empty($b['assignedReporterId']) ? (string) $b['assignedReporterId'] : null;
    if (array_key_exists('deadline', $b)) $data['deadline'] = (string) $b['deadline'];
    if (array_key_exists('status', $b)) $data['status'] = trim((string) $b['status']);
    if (array_key_exists('approvalStatus', $b)) $data['approval_status'] = trim((string) $b['approvalStatus']);
    if (array_key_exists('summary', $b)) $data['summary'] = (string) $b['summary'];
    if (array_key_exists('body', $b)) $data['body'] = (string) $b['body'];
    if (array_key_exists('imageUrl', $b)) $data['image_url'] = (string) $b['imageUrl'];
    if (array_key_exists('mediaType', $b)) $data['media_type'] = (string) $b['mediaType'];
    if (array_key_exists('videoUrl', $b)) $data['video_url'] = !empty($b['videoUrl']) ? (string) $b['videoUrl'] : null;
    if (array_key_exists('sourceProtocol', $b)) $data['source_protocol'] = !empty($b['sourceProtocol']) ? (string) $b['sourceProtocol'] : null;
    if (array_key_exists('approvedBy', $b)) $data['approved_by'] = !empty($b['approvedBy']) ? (string) $b['approvedBy'] : null;
    if (array_key_exists('publishedAt', $b)) $data['published_at'] = !empty($b['publishedAt']) ? (string) $b['publishedAt'] : null;
    if (array_key_exists('aiGenerated', $b)) $data['ai_generated'] = !empty($b['aiGenerated']) ? 1 : 0;
    if (array_key_exists('sourceUrls', $b)) $data['source_urls_json'] = json_encode($b['sourceUrls'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (array_key_exists('socialCreative', $b)) $data['social_creative_json'] = $b['socialCreative'] !== null ? json_encode($b['socialCreative'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    return $data;
}

function buildTaskDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        return [
            'id' => trim((string) ($b['id'] ?? ('tsk-' . time()))),
            'access_code' => (string) ($b['accessCode'] ?? ''),
            'client_name' => trim((string) ($b['clientName'] ?? '')),
            'campaign_title' => trim((string) ($b['title'] ?? $b['campaignTitle'] ?? '')),
            'service_type' => trim((string) ($b['serviceType'] ?? 'Combo 360°')),
            'city' => trim((string) ($b['city'] ?? 'Franco da Rocha')),
            'stage' => trim((string) ($b['stage'] ?? 'Briefing & Material')),
            'priority' => trim((string) ($b['priority'] ?? 'Normal')),
            'due_date' => (string) ($b['dueDate'] ?? ''),
            'assignee' => (string) ($b['assigneeName'] ?? $b['assignee'] ?? ''),
            'assignee_avatar' => (string) ($b['assigneeAvatar'] ?? ''),
            'deliverable_url' => !empty($b['deliverableUrl']) ? (string) $b['deliverableUrl'] : null,
            'client_notes' => (string) ($b['description'] ?? $b['clientNotes'] ?? ''),
            'client_feedback' => !empty($b['clientFeedback']) ? (string) $b['clientFeedback'] : null,
            'outdoor_code' => !empty($b['outdoorCode']) ? (string) $b['outdoorCode'] : null,
            'checklist_json' => json_encode($b['checklist'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'updated_at_label' => (string) ($b['updatedAt'] ?? date('d/m/Y · H:i')),
        ];
    }

    $data = [];
    if (array_key_exists('accessCode', $b)) $data['access_code'] = (string) $b['accessCode'];
    if (array_key_exists('clientName', $b)) $data['client_name'] = trim((string) $b['clientName']);
    if (array_key_exists('title', $b) || array_key_exists('campaignTitle', $b)) {
        $data['campaign_title'] = trim((string) ($b['title'] ?? $b['campaignTitle'] ?? ''));
    }
    if (array_key_exists('serviceType', $b)) $data['service_type'] = trim((string) $b['serviceType']);
    if (array_key_exists('city', $b)) $data['city'] = trim((string) $b['city']);
    if (array_key_exists('stage', $b)) $data['stage'] = trim((string) $b['stage']);
    if (array_key_exists('priority', $b)) $data['priority'] = trim((string) $b['priority']);
    if (array_key_exists('dueDate', $b)) $data['due_date'] = (string) $b['dueDate'];
    if (array_key_exists('assigneeName', $b) || array_key_exists('assignee', $b)) {
        $data['assignee'] = (string) ($b['assigneeName'] ?? $b['assignee'] ?? '');
    }
    if (array_key_exists('assigneeAvatar', $b)) $data['assignee_avatar'] = (string) $b['assigneeAvatar'];
    if (array_key_exists('deliverableUrl', $b)) $data['deliverable_url'] = !empty($b['deliverableUrl']) ? (string) $b['deliverableUrl'] : null;
    if (array_key_exists('description', $b) || array_key_exists('clientNotes', $b)) {
        $data['client_notes'] = (string) ($b['description'] ?? $b['clientNotes'] ?? '');
    }
    if (array_key_exists('clientFeedback', $b)) $data['client_feedback'] = !empty($b['clientFeedback']) ? (string) $b['clientFeedback'] : null;
    if (array_key_exists('outdoorCode', $b)) $data['outdoor_code'] = !empty($b['outdoorCode']) ? (string) $b['outdoorCode'] : null;
    if (array_key_exists('checklist', $b)) $data['checklist_json'] = json_encode($b['checklist'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (array_key_exists('updatedAt', $b)) $data['updated_at_label'] = (string) $b['updatedAt'];
    return $data;
}

function buildFinancialDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        return [
            'id' => trim((string) ($b['id'] ?? ('fin-' . time()))),
            'type' => trim((string) ($b['type'] ?? 'Receita')),
            'description' => trim((string) ($b['description'] ?? '')),
            'counterparty_name' => trim((string) ($b['counterpartyName'] ?? $b['clientOrVendor'] ?? '')),
            'counterparty_role' => trim((string) ($b['counterpartyRole'] ?? 'Anunciante / Cliente')),
            'cost_center' => trim((string) ($b['costCenter'] ?? $b['category'] ?? 'Operações FortMídia')),
            'due_date' => (string) ($b['dueDate'] ?? ''),
            'amount' => (float) ($b['amount'] ?? 0),
            'status' => trim((string) ($b['status'] ?? 'Pendente')),
            'payment_method' => trim((string) ($b['paymentMethod'] ?? 'PIX')),
            'invoice_ref' => !empty($b['invoiceRef'] ?? $b['referenceCode'] ?? null)
                ? (string) ($b['invoiceRef'] ?? $b['referenceCode'])
                : null,
        ];
    }

    $data = [];
    if (array_key_exists('type', $b)) $data['type'] = trim((string) $b['type']);
    if (array_key_exists('description', $b)) $data['description'] = trim((string) $b['description']);
    if (array_key_exists('counterpartyName', $b) || array_key_exists('clientOrVendor', $b)) {
        $data['counterparty_name'] = trim((string) ($b['counterpartyName'] ?? $b['clientOrVendor'] ?? ''));
    }
    if (array_key_exists('counterpartyRole', $b)) $data['counterparty_role'] = trim((string) $b['counterpartyRole']);
    if (array_key_exists('costCenter', $b) || array_key_exists('category', $b)) {
        $data['cost_center'] = trim((string) ($b['costCenter'] ?? $b['category'] ?? ''));
    }
    if (array_key_exists('dueDate', $b)) $data['due_date'] = (string) $b['dueDate'];
    if (array_key_exists('amount', $b)) $data['amount'] = (float) $b['amount'];
    if (array_key_exists('status', $b)) $data['status'] = trim((string) $b['status']);
    if (array_key_exists('paymentMethod', $b)) $data['payment_method'] = trim((string) $b['paymentMethod']);
    if (array_key_exists('invoiceRef', $b) || array_key_exists('referenceCode', $b)) {
        $ref = $b['invoiceRef'] ?? $b['referenceCode'] ?? null;
        $data['invoice_ref'] = !empty($ref) ? (string) $ref : null;
    }
    return $data;
}

function buildCampaignDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        return [
            'id' => trim((string) ($b['id'] ?? ('adv-' . time()))),
            'advertiser' => trim((string) ($b['advertiser'] ?? '')),
            'title' => trim((string) ($b['title'] ?? '')),
            'ad_type' => trim((string) ($b['adType'] ?? 'Patrocínio')),
            'city' => trim((string) ($b['city'] ?? 'Franco da Rocha')),
            'placement_spec' => (string) ($b['placementSpec'] ?? ''),
            'start_date' => (string) ($b['startDate'] ?? ''),
            'end_date' => (string) ($b['endDate'] ?? ''),
            'contract_value' => (float) ($b['value'] ?? $b['contractValue'] ?? 0),
            'status' => trim((string) ($b['status'] ?? 'Programada')),
            'artwork_status' => trim((string) ($b['artworkStatus'] ?? 'Aguardando Material')),
            'creative_url' => !empty($b['creativeUrl']) ? (string) $b['creativeUrl'] : null,
            'checking_notes' => (string) ($b['checkingNotes'] ?? ''),
            'account_manager' => (string) ($b['accountManager'] ?? 'Comercial FortMídia'),
        ];
    }

    $data = [];
    if (array_key_exists('advertiser', $b)) $data['advertiser'] = trim((string) $b['advertiser']);
    if (array_key_exists('title', $b)) $data['title'] = trim((string) $b['title']);
    if (array_key_exists('adType', $b)) $data['ad_type'] = trim((string) $b['adType']);
    if (array_key_exists('city', $b)) $data['city'] = trim((string) $b['city']);
    if (array_key_exists('placementSpec', $b)) $data['placement_spec'] = (string) $b['placementSpec'];
    if (array_key_exists('startDate', $b)) $data['start_date'] = (string) $b['startDate'];
    if (array_key_exists('endDate', $b)) $data['end_date'] = (string) $b['endDate'];
    if (array_key_exists('value', $b) || array_key_exists('contractValue', $b)) {
        $data['contract_value'] = (float) ($b['value'] ?? $b['contractValue'] ?? 0);
    }
    if (array_key_exists('status', $b)) $data['status'] = trim((string) $b['status']);
    if (array_key_exists('artworkStatus', $b)) $data['artwork_status'] = trim((string) $b['artworkStatus']);
    if (array_key_exists('creativeUrl', $b)) $data['creative_url'] = !empty($b['creativeUrl']) ? (string) $b['creativeUrl'] : null;
    if (array_key_exists('checkingNotes', $b)) $data['checking_notes'] = (string) $b['checkingNotes'];
    if (array_key_exists('accountManager', $b)) $data['account_manager'] = (string) $b['accountManager'];
    return $data;
}

function buildOutdoorDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        $biweekly = (float) ($b['bimonthlyPrice'] ?? $b['biweeklyRate'] ?? 1350);
        return [
            'id' => trim((string) ($b['id'] ?? ('ooh-' . time()))),
            'code' => trim((string) ($b['code'] ?? ('OOH-' . random_int(100, 999)))),
            'city' => trim((string) ($b['city'] ?? 'Franco da Rocha')),
            'location_name' => trim((string) ($b['title'] ?? $b['locationName'] ?? '')),
            'address_reference' => (string) ($b['address'] ?? $b['addressReference'] ?? ''),
            'dimensions' => (string) ($b['dimensions'] ?? '9,00m x 3,00m'),
            'lighting' => (string) ($b['lighting'] ?? 'Iluminado (Frontlight)'),
            'lat' => (float) ($b['lat'] ?? -23.3219),
            'lng' => (float) ($b['lng'] ?? -46.7272),
            'monthly_rate' => (float) ($b['monthlyRate'] ?? ($biweekly * 1.7)),
            'biweekly_rate' => $biweekly,
            'availability' => trim((string) ($b['availability'] ?? 'Disponível')),
            'current_advertiser' => !empty($b['currentAdvertiser']) ? (string) $b['currentAdvertiser'] : null,
            'occupied_until' => !empty($b['availableFrom'] ?? $b['occupiedUntil'] ?? null)
                ? (string) ($b['availableFrom'] ?? $b['occupiedUntil'])
                : null,
            'photo_url' => (string) ($b['photoUrl'] ?? ''),
            'daily_traffic_estimate' => (string) ($b['dailyTrafficEstimate'] ?? ''),
            'notes' => !empty($b['notes']) ? (string) $b['notes'] : null,
        ];
    }

    $data = [];
    if (array_key_exists('code', $b)) $data['code'] = trim((string) $b['code']);
    if (array_key_exists('city', $b)) $data['city'] = trim((string) $b['city']);
    if (array_key_exists('title', $b) || array_key_exists('locationName', $b)) {
        $data['location_name'] = trim((string) ($b['title'] ?? $b['locationName'] ?? ''));
    }
    if (array_key_exists('address', $b) || array_key_exists('addressReference', $b)) {
        $data['address_reference'] = (string) ($b['address'] ?? $b['addressReference'] ?? '');
    }
    if (array_key_exists('dimensions', $b)) $data['dimensions'] = (string) $b['dimensions'];
    if (array_key_exists('lighting', $b)) $data['lighting'] = (string) $b['lighting'];
    if (array_key_exists('lat', $b)) $data['lat'] = (float) $b['lat'];
    if (array_key_exists('lng', $b)) $data['lng'] = (float) $b['lng'];
    if (array_key_exists('monthlyRate', $b)) $data['monthly_rate'] = (float) $b['monthlyRate'];
    if (array_key_exists('bimonthlyPrice', $b) || array_key_exists('biweeklyRate', $b)) {
        $data['biweekly_rate'] = (float) ($b['bimonthlyPrice'] ?? $b['biweeklyRate'] ?? 0);
    }
    if (array_key_exists('availability', $b)) $data['availability'] = trim((string) $b['availability']);
    if (array_key_exists('currentAdvertiser', $b)) $data['current_advertiser'] = !empty($b['currentAdvertiser']) ? (string) $b['currentAdvertiser'] : null;
    if (array_key_exists('availableFrom', $b) || array_key_exists('occupiedUntil', $b)) {
        $until = $b['availableFrom'] ?? $b['occupiedUntil'] ?? null;
        $data['occupied_until'] = !empty($until) ? (string) $until : null;
    }
    if (array_key_exists('photoUrl', $b)) $data['photo_url'] = (string) $b['photoUrl'];
    if (array_key_exists('dailyTrafficEstimate', $b)) $data['daily_traffic_estimate'] = (string) $b['dailyTrafficEstimate'];
    if (array_key_exists('notes', $b)) $data['notes'] = !empty($b['notes']) ? (string) $b['notes'] : null;
    return $data;
}

function buildCitizenReportDbRow(array $b, bool $isCreate = false): array
{
    if ($isCreate) {
        return [
            'id' => trim((string) ($b['id'] ?? ('rep-' . time()))),
            'protocol' => trim((string) ($b['protocol'] ?? ('FC-' . date('Y') . '-' . random_int(1000, 9999)))),
            'citizen_name' => trim((string) ($b['citizenName'] ?? 'Cidadão')),
            'contact' => trim((string) ($b['contact'] ?? '')),
            'city' => trim((string) ($b['city'] ?? 'Franco da Rocha')),
            'neighborhood' => trim((string) ($b['neighborhood'] ?? '')),
            'category' => trim((string) ($b['category'] ?? 'Zeladoria & Infraestrutura')),
            'urgency' => trim((string) ($b['urgency'] ?? 'Normal')),
            'title' => trim((string) ($b['title'] ?? '')),
            'description' => trim((string) ($b['description'] ?? '')),
            'status' => trim((string) ($b['status'] ?? 'Aguardando Triagem')),
            'triage_score' => isset($b['triageScore']) ? (int) $b['triageScore'] : null,
            'assigned_editor' => !empty($b['assignedEditor']) ? (string) $b['assignedEditor'] : null,
            'official_response_note' => !empty($b['officialResponseNote']) ? (string) $b['officialResponseNote'] : null,
            'response_author' => !empty($b['responseAuthor']) ? (string) $b['responseAuthor'] : null,
            'response_sent_at' => !empty($b['responseSentAt']) ? (string) $b['responseSentAt'] : null,
            'forwarded_at' => !empty($b['forwardedAt']) ? (string) $b['forwardedAt'] : null,
            'forwarded_to' => !empty($b['forwardedTo']) ? (string) $b['forwardedTo'] : null,
            'created_at_label' => (string) ($b['createdAt'] ?? date('d/m/Y · H:i')),
        ];
    }

    $data = [];
    if (array_key_exists('citizenName', $b)) $data['citizen_name'] = trim((string) $b['citizenName']);
    if (array_key_exists('contact', $b)) $data['contact'] = trim((string) $b['contact']);
    if (array_key_exists('city', $b)) $data['city'] = trim((string) $b['city']);
    if (array_key_exists('neighborhood', $b)) $data['neighborhood'] = trim((string) $b['neighborhood']);
    if (array_key_exists('category', $b)) $data['category'] = trim((string) $b['category']);
    if (array_key_exists('urgency', $b)) $data['urgency'] = trim((string) $b['urgency']);
    if (array_key_exists('title', $b)) $data['title'] = trim((string) $b['title']);
    if (array_key_exists('description', $b)) $data['description'] = trim((string) $b['description']);
    if (array_key_exists('status', $b)) $data['status'] = trim((string) $b['status']);
    if (array_key_exists('triageScore', $b)) $data['triage_score'] = $b['triageScore'] !== null ? (int) $b['triageScore'] : null;
    if (array_key_exists('assignedEditor', $b)) $data['assigned_editor'] = !empty($b['assignedEditor']) ? (string) $b['assignedEditor'] : null;
    if (array_key_exists('officialResponseNote', $b)) $data['official_response_note'] = !empty($b['officialResponseNote']) ? (string) $b['officialResponseNote'] : null;
    if (array_key_exists('responseAuthor', $b)) $data['response_author'] = !empty($b['responseAuthor']) ? (string) $b['responseAuthor'] : null;
    if (array_key_exists('responseSentAt', $b)) $data['response_sent_at'] = !empty($b['responseSentAt']) ? (string) $b['responseSentAt'] : null;
    if (array_key_exists('forwardedAt', $b)) $data['forwarded_at'] = !empty($b['forwardedAt']) ? (string) $b['forwardedAt'] : null;
    if (array_key_exists('forwardedTo', $b)) $data['forwarded_to'] = !empty($b['forwardedTo']) ? (string) $b['forwardedTo'] : null;
    return $data;
}

// ----------------------------------------------------------------------------
// 5. Resolução da Rota (/api/...)
// ----------------------------------------------------------------------------
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
// Suporte seguro a X-HTTP-Method-Override (somente POST -> PUT/PATCH/DELETE) para hospedagens cPanel/WAF que bloqueiam DELETE
if ($method === 'POST') {
    $override = strtoupper(trim((string) ($_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE'] ?? '')));
    if (in_array($override, ['PUT', 'PATCH', 'DELETE'], true)) {
        $method = $override;
    }
}
$requestUriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/api/index.php')), '/');

if ($scriptDir !== '' && str_starts_with($requestUriPath, $scriptDir)) {
    $routePath = substr($requestUriPath, strlen($scriptDir));
} elseif (str_starts_with($requestUriPath, '/api')) {
    $routePath = substr($requestUriPath, 4);
} else {
    $routePath = $requestUriPath;
}

$routePath = '/' . trim($routePath, '/');
$segments = $routePath === '/' ? [] : explode('/', trim($routePath, '/'));
$resource = $segments[0] ?? '';
$subResource = isset($segments[1]) ? urldecode($segments[1]) : null;
$subItemId = isset($segments[2]) ? urldecode($segments[2]) : null;
$reservedSubRoutes = ['leads', 'contracts', 'tasks', 'login', 'me', 'logout', 'setup-admin', 'seed'];
$itemId = $subItemId !== null
    ? $subItemId
    : ($subResource !== null && !in_array($subResource, $reservedSubRoutes, true) ? $subResource : null);

// ----------------------------------------------------------------------------
// 6. Rotas Públicas de Diagnóstico & Config
// ----------------------------------------------------------------------------
if ($resource === 'health' && $method === 'GET') {
    jsonResponse(200, [
        'ok' => true,
        'service' => 'fortmidia-fortnews-php-mysql-api',
        'timestamp' => gmdate('c'),
    ]);
}

if ($resource === 'public-config' && $method === 'GET') {
    jsonResponse(200, [
        'mapsApiKey' => (string) ($config['google_maps_api_key'] ?? ''),
        'aiScannerReady' => !empty($config['gemini_api_key']),
    ]);
}

// Estado público somente leitura para os portais FortMídia e FortNews (desktop e celular)
if ($resource === 'public-state' && $method === 'GET') {
    $pdo = getPdo($config);
    ensureAppStateSnapshotsTable($pdo);
    $publicState = [];

    if (getTableColumns($pdo, 'app_state_snapshots') !== []) {
        $stmt = $pdo->prepare(
            'SELECT payload_json FROM app_state_snapshots WHERE snapshot_key = :k LIMIT 1'
        );
        $stmt->execute([':k' => 'fortmidia_portal_state']);
        $row = $stmt->fetch();
        if ($row && !empty($row['payload_json'])) {
            $decoded = json_decode((string) $row['payload_json'], true);
            if (is_array($decoded)) {
                $publicAllowlist = [
                    'siteSettings',
                    'newsPortalSettings',
                    'siteAdBanners',
                    'siteAdsConfig',
                    'podcastShows',
                    'quotas',
                    'galleryItems',
                    'popupConfig',
                ];
                foreach ($publicAllowlist as $key) {
                    if (array_key_exists($key, $decoded)) {
                        $publicState[$key] = $decoded[$key];
                    }
                }
            }
        }
    }

    if (getTableColumns($pdo, 'outdoor_points') !== []) {
        $outdoorRows = $pdo->query('SELECT * FROM outdoor_points ORDER BY code ASC LIMIT 300')->fetchAll();
        if (count($outdoorRows) > 0) {
            $publicState['outdoorPoints'] = array_map('formatOutdoorRow', $outdoorRows);
        }
    }

    jsonResponse(200, ['state' => $publicState]);
}

// ----------------------------------------------------------------------------
// 7. Autenticação (/api/auth/setup-admin, /login, /me, /logout)
// ----------------------------------------------------------------------------
if ($resource === 'auth') {
    $pdo = getPdo($config);

    // Bootstrap único do primeiro Super Admin (funciona apenas com a tabela users vazia)
    if ($subResource === 'setup-admin' && $method === 'POST') {
        $count = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        if ($count > 0) {
            jsonResponse(409, ['error' => 'O Super Admin inicial já foi configurado.']);
        }
        $body = readJsonBody();
        $name = trim((string) ($body['name'] ?? 'Emerson Carneiro dos Santos'));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
            jsonResponse(400, ['error' => 'Informe um e-mail válido e uma senha com pelo menos 8 caracteres.']);
        }

        $id = 'usr-01';
        $hash = password_hash($password, PASSWORD_BCRYPT);
        $stmt = $pdo->prepare(
            'INSERT INTO users (id, name, role, hierarchy_level, department, email, phone, password_hash, active)
             VALUES (:id, :name, :role, 1, :department, :email, :phone, :password_hash, 1)'
        );
        $stmt->execute([
            ':id' => $id,
            ':name' => $name,
            ':role' => 'Super Admin / Diretoria',
            ':department' => 'Diretoria Executiva, Editor-Chefe & Super Admin',
            ':email' => $email,
            ':phone' => '(11) 95779-2424',
            ':password_hash' => $hash,
        ]);

        jsonResponse(201, ['ok' => true, 'message' => 'Super Admin criado com sucesso.']);
    }

    if ($subResource === 'login' && $method === 'POST') {
        $body = readJsonBody();
        $rawUsername = trim((string) ($body['username'] ?? ''));
        $username = normalizeSimpleLogin($rawUsername);
        $password = (string) ($body['password'] ?? '');

        if ($username === '' || $password === '') {
            jsonResponse(400, ['error' => 'Informe usuário e senha para continuar.']);
        }

        // Busca todos os usuários e compara com normalização (nome simples, primeiro nome, login_name, e-mail ou prefixo)
        $allUsers = $pdo->query('SELECT * FROM users ORDER BY hierarchy_level ASC, id ASC')->fetchAll();
        $candidates = [];
        foreach ($allUsers as $u) {
            $uEmail = normalizeSimpleLogin((string) ($u['email'] ?? ''));
            $uPrefix = str_contains($uEmail, '@') ? explode('@', $uEmail)[0] : $uEmail;
            $uLogin = normalizeSimpleLogin((string) ($u['login_name'] ?? ''));
            $uName = normalizeSimpleLogin((string) ($u['name'] ?? ''));
            $uFirst = explode(' ', $uName)[0] ?? '';
            $isSuper = ((int) ($u['hierarchy_level'] ?? 99)) === 1;

            if (
                ($uLogin !== '' && $username === $uLogin) ||
                ($uEmail !== '' && $username === $uEmail) ||
                ($uPrefix !== '' && $username === $uPrefix) ||
                ($uName !== '' && $username === $uName) ||
                ($uFirst !== '' && $username === $uFirst) ||
                ($isSuper && in_array($username, ['admin', 'diretoria'], true))
            ) {
                $candidates[] = $u;
            }
        }

        $matchedRow = null;
        foreach ($candidates as $cand) {
            if (password_verify($password, (string) ($cand['password_hash'] ?? ''))) {
                $matchedRow = $cand;
                break;
            }
        }

        if (!$matchedRow) {
            jsonResponse(401, ['error' => 'Usuário ou senha inválidos.']);
        }
        if (!(bool) $matchedRow['active']) {
            jsonResponse(403, ['error' => 'Este usuário encontra-se inativo.']);
        }

        ensureUserSessionsTable($pdo);
        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $ttlHours = max(24, (int) ($config['session_ttl_hours'] ?? 720));
        $ttlSeconds = $ttlHours * 3600;
        $expiresAt = gmdate('Y-m-d H:i:s', time() + $ttlSeconds);

        $ins = $pdo->prepare(
            'INSERT INTO user_sessions (user_id, token_hash, ip_address, user_agent, expires_at)
             VALUES (:user_id, :token_hash, :ip, :ua, :expires_at)'
        );
        $ins->execute([
            ':user_id' => $matchedRow['id'],
            ':token_hash' => $tokenHash,
            ':ip' => substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64),
            ':ua' => substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
            ':expires_at' => $expiresAt,
        ]);

        setSessionCookie($rawToken, $ttlSeconds);

        jsonResponse(200, [
            'token' => $rawToken,
            'expiresAt' => $expiresAt,
            'user' => formatUserRow($matchedRow),
        ]);
    }

    if ($subResource === 'me' && $method === 'GET') {
        $user = requireAuth($pdo);
        // Renova janela deslizante da sessão (30 dias) para manter permanência no refresh (desktop e mobile)
        $currentToken = extractSessionToken();
        if ($currentToken !== null) {
            $ttlHours = max(24, (int) ($config['session_ttl_hours'] ?? 720));
            $ttlSeconds = $ttlHours * 3600;
            $newExpiresAt = gmdate('Y-m-d H:i:s', time() + $ttlSeconds);
            try {
                $upd = $pdo->prepare('UPDATE user_sessions SET expires_at = :exp WHERE token_hash = :th');
                $upd->execute([
                    ':exp' => $newExpiresAt,
                    ':th' => hash('sha256', $currentToken),
                ]);
                setSessionCookie($currentToken, $ttlSeconds);
            } catch (Throwable) {
                // Não interrompe retorno de /auth/me caso a renovação falhe
            }
        }
        jsonResponse(200, ['user' => $user, 'sessionActive' => true]);
    }

    if ($subResource === 'logout' && $method === 'POST') {
        $token = extractSessionToken();
        if ($token !== null) {
            $stmt = $pdo->prepare('DELETE FROM user_sessions WHERE token_hash = :token_hash');
            $stmt->execute([':token_hash' => hash('sha256', $token)]);
        }
        clearSessionCookie();
        jsonResponse(200, ['ok' => true]);
    }

    jsonResponse(404, ['error' => 'Endpoint de autenticação não encontrado.']);
}

// ----------------------------------------------------------------------------
// 8. Sincronização de Snapshot Completo (/api/state)
// ----------------------------------------------------------------------------
if ($resource === 'state') {
    $pdo = getPdo($config);
    ensureAppStateSnapshotsTable($pdo);
    $user = requireAuth($pdo);

    if ($method === 'GET') {
        $stmt = $pdo->prepare(
            'SELECT payload_json, updated_at FROM app_state_snapshots WHERE snapshot_key = :k LIMIT 1'
        );
        $stmt->execute([':k' => 'fortmidia_portal_state']);
        $row = $stmt->fetch();
        if (!$row) {
            jsonResponse(200, ['state' => null]);
        }
        $decodedState = json_decode((string) $row['payload_json'], true);
        if (is_array($decodedState)) {
            // Nunca ressuscita tabelas SQL dedicadas a partir de snapshots antigos
            foreach (['contracts', 'leads', 'clientTasks', 'pautas', 'citizenReports', 'teamMembers'] as $sqlKey) {
                unset($decodedState[$sqlKey]);
            }
        }
        jsonResponse(200, [
            'state' => $decodedState,
            'updatedAt' => $row['updated_at'],
        ]);
    }

    if ($method === 'PUT' || $method === 'POST') {
        $body = readJsonBody();
        if (!isset($body['state']) || !is_array($body['state'])) {
            jsonResponse(400, ['error' => 'Payload "state" inválido.']);
        }
        foreach (['contracts', 'leads', 'clientTasks', 'pautas', 'citizenReports', 'teamMembers'] as $sqlKey) {
            unset($body['state'][$sqlKey]);
        }

        // Proteção server-side: apenas Super Admin (Nível 1) pode excluir agendamentos de estúdio ou programas da grade oficial
        if ((int) ($user['hierarchyLevel'] ?? 99) !== 1) {
            $existingStmt = $pdo->prepare(
                'SELECT payload_json FROM app_state_snapshots WHERE snapshot_key = :k LIMIT 1'
            );
            $existingStmt->execute([':k' => 'fortmidia_portal_state']);
            $existingRow = $existingStmt->fetch();
            if ($existingRow && !empty($existingRow['payload_json'])) {
                $existingState = json_decode((string) $existingRow['payload_json'], true);
                if (is_array($existingState)) {
                    $extractIds = static function (array $source, string $key): array {
                        if (!isset($source[$key]) || !is_array($source[$key])) {
                            return [];
                        }
                        $ids = [];
                        foreach ($source[$key] as $item) {
                            if (is_array($item) && isset($item['id']) && (is_string($item['id']) || is_int($item['id']))) {
                                $id = trim((string) $item['id']);
                                if ($id !== '') {
                                    $ids[$id] = true;
                                }
                            }
                        }
                        return $ids;
                    };

                    $prevBookingIds = $extractIds($existingState, 'studioBookings');
                    $nextBookingIds = $extractIds($body['state'], 'studioBookings');
                    foreach (array_keys($prevBookingIds) as $bkId) {
                        if (!isset($nextBookingIds[$bkId])) {
                            jsonResponse(403, ['error' => 'Apenas o Super Admin pode excluir agendamentos do Estúdio.']);
                        }
                    }

                    $prevShowIds = $extractIds($existingState, 'podcastShows');
                    $nextShowIds = $extractIds($body['state'], 'podcastShows');
                    foreach (array_keys($prevShowIds) as $showId) {
                        if (!isset($nextShowIds[$showId])) {
                            jsonResponse(403, ['error' => 'Apenas o Super Admin pode excluir programas da Grade Oficial do Estúdio.']);
                        }
                    }
                }
            }
        }

        $encoded = json_encode($body['state'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (!is_string($encoded) || $encoded === '') {
            jsonResponse(400, ['error' => 'Não foi possível serializar as configurações CMS para JSON válido.']);
        }
        $stmt = $pdo->prepare(
            'INSERT INTO app_state_snapshots (snapshot_key, payload_json, updated_by)
             VALUES (:k, :payload, :uid)
             ON DUPLICATE KEY UPDATE payload_json = VALUES(payload_json), updated_by = VALUES(updated_by)'
        );
        $stmt->execute([
            ':k' => 'fortmidia_portal_state',
            ':payload' => $encoded,
            ':uid' => $user['id'],
        ]);
        jsonResponse(200, ['ok' => true, 'updatedAt' => gmdate('c')]);
    }
}

// ----------------------------------------------------------------------------
// 9. Rotina de Carga Inicial no MySQL (/api/sync/seed) — Super Admin / Admin
// ----------------------------------------------------------------------------
if ($resource === 'sync' && $subResource === 'seed' && $method === 'POST') {
    $pdo = getPdo($config);
    ensureAppStateSnapshotsTable($pdo);
    $admin = requireAdmin($pdo);
    $body = readJsonBody();

    $inserted = [
        'contracts' => 0,
        'leads' => 0,
        'users' => 0,
        'pautas' => 0,
        'financialEntries' => 0,
        'campaigns' => 0,
        'outdoors' => 0,
        'citizenReports' => 0,
        'clientTasks' => 0,
    ];

    $countRowsSafe = static function (PDO $db, string $table): int {
        if (getTableColumns($db, $table) === []) {
            return 0;
        }
        try {
            return (int) $db->query('SELECT COUNT(*) FROM `' . $table . '`')->fetchColumn();
        } catch (Throwable) {
            return 0;
        }
    };

    try {
        $existingCounts = [
            'contracts' => $countRowsSafe($pdo, 'crm_contracts'),
            'leads' => $countRowsSafe($pdo, 'crm_leads'),
            'pautas' => $countRowsSafe($pdo, 'news_pautas'),
            'financialEntries' => $countRowsSafe($pdo, 'financial_entries'),
            'campaigns' => $countRowsSafe($pdo, 'campaigns'),
            'outdoors' => $countRowsSafe($pdo, 'outdoor_points'),
            'citizenReports' => $countRowsSafe($pdo, 'citizen_reports'),
            'clientTasks' => $countRowsSafe($pdo, 'crm_client_tasks'),
            'users' => $countRowsSafe($pdo, 'users'),
            'snapshots' => $countRowsSafe($pdo, 'app_state_snapshots'),
        ];

        $alreadyInitialized =
            $existingCounts['snapshots'] > 0 ||
            $existingCounts['contracts'] > 0 ||
            $existingCounts['leads'] > 0 ||
            $existingCounts['pautas'] > 0 ||
            $existingCounts['financialEntries'] > 0 ||
            $existingCounts['citizenReports'] > 0 ||
            $existingCounts['users'] > 1;

        if (!$alreadyInitialized) {
            if ($existingCounts['contracts'] === 0) {
                foreach ((array) ($body['contracts'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['contracts'] += insertFilteredRow($pdo, 'crm_contracts', buildContractDbRow($row, true), true);
                }
            }

            if ($existingCounts['leads'] === 0) {
                foreach ((array) ($body['leads'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['leads'] += insertFilteredRow($pdo, 'crm_leads', buildLeadDbRow($row, true), true);
                }
            }

            if ($existingCounts['pautas'] === 0) {
                foreach ((array) ($body['pautas'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['pautas'] += insertFilteredRow($pdo, 'news_pautas', buildPautaDbRow($row, true), true);
                }
            }

            if ($existingCounts['financialEntries'] === 0 && getTableColumns($pdo, 'financial_entries') !== []) {
                foreach ((array) ($body['financialEntries'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['financialEntries'] += insertFilteredRow($pdo, 'financial_entries', buildFinancialDbRow($row, true), true);
                }
            }

            if ($existingCounts['campaigns'] === 0 && getTableColumns($pdo, 'campaigns') !== []) {
                foreach ((array) ($body['campaigns'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['campaigns'] += insertFilteredRow($pdo, 'campaigns', buildCampaignDbRow($row, true), true);
                }
            }

            if ($existingCounts['citizenReports'] === 0) {
                foreach ((array) ($body['citizenReports'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['citizenReports'] += insertFilteredRow($pdo, 'citizen_reports', buildCitizenReportDbRow($row, true), true);
                }
            }

            if ($existingCounts['clientTasks'] === 0 && getTableColumns($pdo, 'crm_client_tasks') !== []) {
                foreach ((array) ($body['clientTasks'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $inserted['clientTasks'] += insertFilteredRow($pdo, 'crm_client_tasks', buildTaskDbRow($row, true), true);
                }
            }

            // Usuários iniciais: somente na primeira instalação (apenas 1 usuário inicial)
            if ($existingCounts['users'] <= 1) {
                ensureUsersLoginNameColumn($pdo);
                foreach ((array) ($body['users'] ?? []) as $row) {
                    if (!is_array($row)) continue;
                    $email = strtolower(trim((string) ($row['email'] ?? '')));
                    $rawLogin = trim((string) ($row['loginName'] ?? ''));
                    $rawPass = (string) ($row['password'] ?? '');
                    $loginSlug = $rawLogin !== ''
                        ? slugifyLoginName($rawLogin)
                        : ($email !== '' && str_contains($email, '@')
                            ? slugifyLoginName(explode('@', $email)[0])
                            : slugifyLoginName(explode(' ', (string) ($row['name'] ?? ''))[0]));
                    if ($email === '' && $loginSlug !== '') {
                        $email = $loginSlug . '@fortmidia.local';
                    }
                    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($rawPass) < 6) {
                        continue;
                    }
                    $userDbRow = [
                        'id' => trim((string) ($row['id'] ?? ('usr-' . bin2hex(random_bytes(4))))),
                        'name' => trim((string) ($row['name'] ?? 'Membro FortMídia')),
                        'login_name' => $loginSlug !== '' ? $loginSlug : null,
                        'role' => trim((string) ($row['role'] ?? 'Executivo Comercial')),
                        'hierarchy_level' => (int) ($row['hierarchyLevel'] ?? 4),
                        'department' => trim((string) ($row['department'] ?? 'Operações FortMídia')),
                        'email' => $email,
                        'phone' => trim((string) ($row['phone'] ?? '')),
                        'password_hash' => password_hash($rawPass, PASSWORD_BCRYPT),
                        'avatar_url' => (string) ($row['avatarUrl'] ?? ''),
                        'bio' => (string) ($row['bio'] ?? ''),
                        'linked_client_name' => !empty($row['linkedClientName']) ? (string) $row['linkedClientName'] : null,
                        'allowed_modules_json' => json_encode($row['allowedModules'] ?? [], JSON_UNESCAPED_UNICODE),
                        'permissions_json' => json_encode($row['permissions'] ?? [], JSON_UNESCAPED_UNICODE),
                        'active' => !isset($row['active']) || $row['active'] ? 1 : 0,
                    ];
                    $inserted['users'] += insertFilteredRow($pdo, 'users', $userDbRow, true);
                }
            }
        }

        // Pontos de outdoor base só são inseridos se a tabela estiver completamente vazia
        if ($existingCounts['outdoors'] === 0 && getTableColumns($pdo, 'outdoor_points') !== []) {
            foreach ((array) ($body['outdoors'] ?? []) as $row) {
                if (!is_array($row)) continue;
                $inserted['outdoors'] += insertFilteredRow($pdo, 'outdoor_points', buildOutdoorDbRow($row, true), true);
            }
        }

        // Snapshot CMS: NUNCA sobrescreve logotipos e configurações existentes no servidor
        if (
            $existingCounts['snapshots'] === 0 &&
            isset($body['stateSnapshot']) &&
            is_array($body['stateSnapshot']) &&
            getTableColumns($pdo, 'app_state_snapshots') !== []
        ) {
            $encoded = json_encode($body['stateSnapshot'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if (is_string($encoded) && $encoded !== '') {
                $stmt = $pdo->prepare(
                    'INSERT IGNORE INTO app_state_snapshots (snapshot_key, payload_json, updated_by)
                     VALUES (:k, :payload, :uid)'
                );
                $stmt->execute([
                    ':k' => 'fortmidia_portal_state',
                    ':payload' => $encoded,
                    ':uid' => $admin['id'],
                ]);
            }
        }

        jsonResponse(200, [
            'ok' => true,
            'preservedExisting' => $alreadyInitialized,
            'inserted' => $inserted,
            'message' => $alreadyInitialized
                ? 'Dados existentes, notícias, usuários e logotipos foram 100% preservados. Nenhum registro de demonstração foi criado.'
                : 'Sincronização inicial concluída no MySQL.',
        ]);
    } catch (Throwable) {
        jsonResponse(500, [
            'error' => 'Falha ao gravar dados iniciais no MySQL. Verifique se todas as tabelas do schema.sql foram importadas.',
        ]);
    }
}

// ----------------------------------------------------------------------------
// 10. Notícias & Pautas (/api/pautas)
// ----------------------------------------------------------------------------
if ($resource === 'pautas') {
    $pdo = getPdo($config);

    if ($method === 'GET') {
        $user = getAuthenticatedUser($pdo);
        if ($user !== null) {
            $rows = $pdo->query('SELECT * FROM news_pautas ORDER BY created_at DESC LIMIT 300')->fetchAll();
        } else {
            $stmt = $pdo->prepare(
                'SELECT * FROM news_pautas WHERE approval_status = :status ORDER BY created_at DESC LIMIT 150'
            );
            $stmt->execute([':status' => 'Publicada no Site']);
            $rows = $stmt->fetchAll();
        }
        jsonResponse(200, ['items' => array_map('formatPautaRow', $rows)]);
    }

    requireAuth($pdo);

    if ($method === 'POST') {
        ensureNewsPautasMediaColumns($pdo);
        $b = readJsonBody();
        $row = buildPautaDbRow($b, true);
        insertFilteredRow($pdo, 'news_pautas', $row, false);
        $stmt = $pdo->prepare('SELECT * FROM news_pautas WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $row['id']]);
        $saved = $stmt->fetch();
        jsonResponse(201, ['item' => $saved ? formatPautaRow($saved) : array_merge($b, ['id' => $row['id']])]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        ensureNewsPautasMediaColumns($pdo);
        $b = readJsonBody();
        $patch = buildPautaDbRow($b, false);
        updateFilteredRow($pdo, 'news_pautas', $itemId, $patch);
        $stmt = $pdo->prepare('SELECT * FROM news_pautas WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $saved = $stmt->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? formatPautaRow($saved) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        $stmt = $pdo->prepare('DELETE FROM news_pautas WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 10B. Upload de Mídia de Matérias — Fotos & Vídeos (/api/media/upload)
// ----------------------------------------------------------------------------
if ($resource === 'media' && $subResource === 'upload' && $method === 'POST') {
    $pdo = getPdo($config);
    requireAuth($pdo);

    @set_time_limit(120);

    $allowedVideoExts = ['mp4', 'webm', 'mov', 'm4v', 'ogg'];
    $allowedImageExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'];
    $rawKind = strtolower(trim((string) ($_GET['kind'] ?? '')));
    $rawExt = strtolower(preg_replace('/[^a-z0-9]/i', '', (string) ($_GET['ext'] ?? '')) ?: '');
    $contentType = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    $isImage = $rawKind === 'image'
        || ($rawKind !== 'video' && (str_starts_with($contentType, 'image/') || in_array($rawExt, $allowedImageExts, true)));

    $allowedExts = $isImage ? $allowedImageExts : $allowedVideoExts;
    $defaultExt = $isImage ? 'webp' : 'mp4';
    $subDir = $isImage ? 'images' : 'videos';
    $prefix = $isImage ? 'img-' : 'vid-';
    $maxBytes = $isImage ? (15 * 1024 * 1024) : (300 * 1024 * 1024);

    $uploadDir = dirname(__DIR__) . '/uploads/' . $subDir;
    if (!is_dir($uploadDir) && !@mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
        jsonResponse(500, ['error' => "Não foi possível criar a pasta /uploads/{$subDir} no servidor."]);
    }

    $ext = in_array($rawExt, $allowedExts, true) ? $rawExt : $defaultExt;
    $scheme = ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') ? 'https' : 'http';
    $host = trim((string) ($_SERVER['HTTP_HOST'] ?? ''));

    // Suporte a upload em blocos (chunked) — evita limites baixos de post_max_size no PHP/cPanel
    $rawUploadId = trim((string) ($_GET['uploadId'] ?? ''));
    $chunkIndex = isset($_GET['chunkIndex']) ? (int) $_GET['chunkIndex'] : -1;
    $totalChunks = isset($_GET['totalChunks']) ? (int) $_GET['totalChunks'] : 0;

    if ($rawUploadId !== '' && $totalChunks > 1 && $chunkIndex >= 0 && $chunkIndex < $totalChunks) {
        if (!preg_match('/^[a-zA-Z0-9_-]{8,48}$/', $rawUploadId) || $totalChunks > 250) {
            jsonResponse(400, ['error' => 'Parâmetros de upload em blocos inválidos.']);
        }

        $tmpPath = $uploadDir . '/.tmp-' . $rawUploadId . '.' . $ext;
        $openMode = $chunkIndex === 0 ? 'wb' : 'ab';
        if ($chunkIndex > 0 && !file_exists($tmpPath)) {
            jsonResponse(400, ['error' => 'Sessão de upload em blocos expirada ou incompleta. Reenvie o arquivo.']);
        }

        $in = fopen('php://input', 'rb');
        $out = fopen($tmpPath, $openMode);
        if ($in === false || $out === false) {
            if (is_resource($in)) fclose($in);
            if (is_resource($out)) fclose($out);
            jsonResponse(500, ['error' => 'Falha ao gravar bloco de mídia no servidor.']);
        }

        $chunkBytes = 0;
        while (!feof($in)) {
            $buf = fread($in, 65536);
            if ($buf === false) {
                break;
            }
            $chunkBytes += strlen($buf);
            fwrite($out, $buf);
        }
        fclose($in);
        fclose($out);

        clearstatcache(true, $tmpPath);
        $accumulatedBytes = file_exists($tmpPath) ? (int) filesize($tmpPath) : 0;
        if ($chunkBytes <= 0) {
            @unlink($tmpPath);
            jsonResponse(400, ['error' => 'Bloco de upload vazio recebido pelo servidor.']);
        }
        if ($accumulatedBytes > $maxBytes) {
            @unlink($tmpPath);
            jsonResponse(413, ['error' => $isImage ? 'A imagem excede o limite de 15 MB.' : 'O vídeo excede o limite de 300 MB.']);
        }

        if ($chunkIndex < $totalChunks - 1) {
            jsonResponse(200, [
                'ok' => true,
                'partial' => true,
                'chunkIndex' => $chunkIndex,
                'totalChunks' => $totalChunks,
                'receivedBytes' => $accumulatedBytes,
            ]);
        }

        $fileName = $prefix . time() . '-' . bin2hex(random_bytes(5)) . '.' . $ext;
        $targetPath = $uploadDir . '/' . $fileName;
        if (!@rename($tmpPath, $targetPath)) {
            @unlink($tmpPath);
            jsonResponse(500, ['error' => "Falha ao finalizar arquivo em /uploads/{$subDir}."]);
        }
        @chmod($targetPath, 0644);

        $publicPath = '/uploads/' . $subDir . '/' . $fileName;
        $publicUrl = $host !== '' ? ($scheme . '://' . $host . $publicPath) : $publicPath;
        jsonResponse(201, ['ok' => true, 'url' => $publicUrl, 'path' => $publicPath, 'sizeBytes' => $accumulatedBytes]);
    }

    $fileName = $prefix . time() . '-' . bin2hex(random_bytes(5)) . '.' . $ext;
    $targetPath = $uploadDir . '/' . $fileName;
    $publicPath = '/uploads/' . $subDir . '/' . $fileName;
    $publicUrl = $host !== '' ? ($scheme . '://' . $host . $publicPath) : $publicPath;

    if (!empty($_FILES['file']) && is_uploaded_file((string) ($_FILES['file']['tmp_name'] ?? ''))) {
        $origName = (string) ($_FILES['file']['name'] ?? '');
        $parsedExt = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        if (in_array($parsedExt, $allowedExts, true)) {
            $ext = $parsedExt;
            $fileName = $prefix . time() . '-' . bin2hex(random_bytes(5)) . '.' . $ext;
            $targetPath = $uploadDir . '/' . $fileName;
            $publicPath = '/uploads/' . $subDir . '/' . $fileName;
            $publicUrl = $host !== '' ? ($scheme . '://' . $host . $publicPath) : $publicPath;
        }
        $size = (int) ($_FILES['file']['size'] ?? 0);
        if ($size <= 0 || $size > $maxBytes) {
            jsonResponse(413, ['error' => $isImage ? 'Imagem inválida ou acima de 15 MB.' : 'Arquivo de vídeo inválido ou acima de 300 MB.']);
        }
        if (!move_uploaded_file((string) $_FILES['file']['tmp_name'], $targetPath)) {
            jsonResponse(500, ['error' => "Falha ao mover arquivo para /uploads/{$subDir}."]);
        }
        @chmod($targetPath, 0644);
        jsonResponse(201, ['ok' => true, 'url' => $publicUrl, 'path' => $publicPath, 'sizeBytes' => $size]);
    }

    $in = fopen('php://input', 'rb');
    $out = fopen($targetPath, 'wb');
    if ($in === false || $out === false) {
        if (is_resource($in)) fclose($in);
        if (is_resource($out)) fclose($out);
        jsonResponse(500, ['error' => 'Falha ao abrir fluxo de gravação de mídia no servidor.']);
    }

    $totalBytes = 0;
    while (!feof($in)) {
        $chunk = fread($in, 65536);
        if ($chunk === false) {
            break;
        }
        $totalBytes += strlen($chunk);
        if ($totalBytes > $maxBytes) {
            fclose($in);
            fclose($out);
            @unlink($targetPath);
            jsonResponse(413, ['error' => $isImage ? 'A imagem excede o limite de 15 MB.' : 'O vídeo excede o limite de 300 MB.']);
        }
        fwrite($out, $chunk);
    }
    fclose($in);
    fclose($out);

    if ($totalBytes <= 0) {
        @unlink($targetPath);
        jsonResponse(400, ['error' => 'Nenhum dado recebido no upload. Verifique post_max_size/upload_max_filesize no PHP.']);
    }

    @chmod($targetPath, 0644);
    jsonResponse(201, ['ok' => true, 'url' => $publicUrl, 'path' => $publicPath, 'sizeBytes' => $totalBytes]);
}

// ----------------------------------------------------------------------------
// 11. Demandas Cidadãs — Canal Fala Cidadão (/api/demandas)
// ----------------------------------------------------------------------------
if ($resource === 'demandas') {
    $pdo = getPdo($config);

    // Envio público pelo formulário Fala Cidadão
    if ($method === 'POST') {
        $b = readJsonBody();
        $row = buildCitizenReportDbRow($b, true);
        insertFilteredRow($pdo, 'citizen_reports', $row, false);
        $stmt = $pdo->prepare('SELECT * FROM citizen_reports WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $row['id']]);
        $saved = $stmt->fetch();
        jsonResponse(201, ['item' => $saved ? formatCitizenReportRow($saved) : array_merge($b, ['id' => $row['id'], 'protocol' => $row['protocol']])]);
    }

    requireAuth($pdo);

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM citizen_reports ORDER BY created_at DESC LIMIT 300')->fetchAll();
        jsonResponse(200, ['items' => array_map('formatCitizenReportRow', $rows)]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        $b = readJsonBody();
        $patch = buildCitizenReportDbRow($b, false);
        updateFilteredRow($pdo, 'citizen_reports', $itemId, $patch);
        $stmt = $pdo->prepare('SELECT * FROM citizen_reports WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $saved = $stmt->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? formatCitizenReportRow($saved) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        $stmt = $pdo->prepare('DELETE FROM citizen_reports WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 11B. Feira do Rolo & Classificados — Destaque Imóveis + Anti-Golpe (/api/classificados)
// ----------------------------------------------------------------------------
if ($resource === 'classificados') {
    $pdo = getPdo($config);

    // Garante a tabela no MySQL automaticamente no primeiro acesso após deploy
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS classified_listings (
            id VARCHAR(80) PRIMARY KEY,
            code VARCHAR(24) NOT NULL,
            title VARCHAR(200) NOT NULL,
            category VARCHAR(60) NOT NULL,
            negotiation_type VARCHAR(40) NOT NULL DEFAULT 'Venda',
            price DECIMAL(14,2) NULL,
            price_label VARCHAR(40) NULL,
            accepts_trade TINYINT(1) NOT NULL DEFAULT 0,
            trade_interest VARCHAR(240) NULL,
            item_condition VARCHAR(30) NULL,
            city VARCHAR(80) NOT NULL,
            neighborhood VARCHAR(120) NOT NULL DEFAULT '',
            description TEXT NOT NULL,
            image_url MEDIUMTEXT NULL,
            real_estate_json JSON NULL,
            seller_name VARCHAR(140) NOT NULL,
            seller_phone VARCHAR(40) NOT NULL,
            seller_document VARCHAR(40) NULL,
            seller_document_masked VARCHAR(40) NULL,
            seller_document_valid TINYINT(1) NOT NULL DEFAULT 0,
            seller_type VARCHAR(50) NOT NULL DEFAULT 'Particular',
            trust_level VARCHAR(60) NOT NULL DEFAULT 'Moderado',
            featured TINYINT(1) NOT NULL DEFAULT 0,
            status VARCHAR(50) NOT NULL DEFAULT 'Aguardando Moderação',
            risk_level VARCHAR(20) NOT NULL DEFAULT 'Baixo',
            risk_flags_json JSON NULL,
            report_count INT NOT NULL DEFAULT 0,
            reports_json JSON NULL,
            moderation_notes TEXT NULL,
            moderated_by VARCHAR(140) NULL,
            submitter_ip_hash VARCHAR(64) NULL,
            created_at_label VARCHAR(40) NOT NULL,
            updated_at_label VARCHAR(40) NULL,
            created_ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $allowedCategories = [
        'Imóveis', 'Feira do Rolo', 'Veículos', 'Emprego',
        'Oportunidades', 'Negócios & Serviços', 'Eletrônicos & Móveis',
    ];
    $allowedStatuses = [
        'Aguardando Moderação', 'Publicado', 'Quarentena Anti-Golpe',
        'Reprovado', 'Vendido / Encerrado',
    ];
    $allowedTrust = [
        'Verificado FortNews', 'CRECI / Imobiliária Verificada', 'Moderado',
    ];

    $sanitizeSafeImage = function (?string $url): ?string {
        $u = trim((string) $url);
        if ($u === '') return null;
        if (str_starts_with($u, '/') && !str_starts_with($u, '//')) return $u;
        if (preg_match('#^data:image/(jpeg|jpg|png|webp|gif|avif);base64,#i', $u)) {
            return strlen($u) <= 350000 ? $u : null;
        }
        if (preg_match('#^https?://#i', $u)) return substr($u, 0, 1000);
        return null;
    };

    $validateBrDoc = function (string $raw): array {
        $d = preg_replace('/\D/', '', $raw);
        if (strlen($d) === 11 && !preg_match('/^(\d)\1{10}$/', $d)) {
            $ok = true;
            for ($t = 9; $t < 11; $t++) {
                $sum = 0;
                for ($c = 0; $c < $t; $c++) {
                    $sum += (int) $d[$c] * (($t + 1) - $c);
                }
                $rev = ((10 * $sum) % 11) % 10;
                if ((int) $d[$t] !== $rev) {
                    $ok = false;
                    break;
                }
            }
            return [
                'valid' => $ok,
                'digits' => $d,
                'masked' => '***.' . substr($d, 3, 3) . '.' . substr($d, 6, 3) . '-**',
            ];
        }
        if (strlen($d) === 14 && !preg_match('/^(\d)\1{13}$/', $d)) {
            $w1 = [5,4,3,2,9,8,7,6,5,4,3,2];
            $w2 = [6,5,4,3,2,9,8,7,6,5,4,3,2];
            $s1 = 0;
            for ($i = 0; $i < 12; $i++) $s1 += (int) $d[$i] * $w1[$i];
            $r1 = $s1 % 11;
            $d1 = $r1 < 2 ? 0 : 11 - $r1;
            $s2 = 0;
            for ($i = 0; $i < 13; $i++) $s2 += (int) $d[$i] * $w2[$i];
            $r2 = $s2 % 11;
            $d2 = $r2 < 2 ? 0 : 11 - $r2;
            $ok = ((int) $d[12] === $d1 && (int) $d[13] === $d2);
            return [
                'valid' => $ok,
                'digits' => $d,
                'masked' => substr($d, 0, 2) . '.***.***/' . substr($d, 8, 4) . '-**',
            ];
        }
        return ['valid' => false, 'digits' => $d, 'masked' => 'Não validado'];
    };

    $formatClassified = function (array $r, bool $includePrivate): array {
        $item = [
            'id' => (string) $r['id'],
            'code' => (string) $r['code'],
            'title' => (string) $r['title'],
            'category' => (string) $r['category'],
            'negotiationType' => (string) $r['negotiation_type'],
            'price' => $r['price'] !== null ? (float) $r['price'] : null,
            'priceLabel' => $r['price_label'] !== null ? (string) $r['price_label'] : null,
            'acceptsTrade' => (bool) $r['accepts_trade'],
            'tradeInterest' => $r['trade_interest'] !== null ? (string) $r['trade_interest'] : null,
            'itemCondition' => $r['item_condition'] !== null ? (string) $r['item_condition'] : null,
            'city' => (string) $r['city'],
            'neighborhood' => (string) $r['neighborhood'],
            'description' => (string) $r['description'],
            'imageUrl' => $r['image_url'] !== null ? (string) $r['image_url'] : null,
            'realEstate' => !empty($r['real_estate_json']) ? json_decode((string) $r['real_estate_json'], true) : null,
            'sellerName' => (string) $r['seller_name'],
            'sellerPhone' => (string) $r['seller_phone'],
            'sellerDocumentMasked' => (string) ($r['seller_document_masked'] ?? 'Não validado'),
            'sellerDocumentValid' => (bool) $r['seller_document_valid'],
            'sellerType' => (string) $r['seller_type'],
            'trustLevel' => (string) $r['trust_level'],
            'featured' => (bool) $r['featured'],
            'status' => (string) $r['status'],
            'riskLevel' => (string) $r['risk_level'],
            'riskFlags' => !empty($r['risk_flags_json']) ? (json_decode((string) $r['risk_flags_json'], true) ?: []) : [],
            'reportCount' => (int) $r['report_count'],
            'createdAt' => (string) $r['created_at_label'],
            'updatedAt' => $r['updated_at_label'] !== null ? (string) $r['updated_at_label'] : null,
        ];
        // Limpa chaves opcionais nulas
        foreach (['priceLabel', 'tradeInterest', 'itemCondition', 'imageUrl', 'realEstate', 'updatedAt'] as $k) {
            if (!isset($item[$k]) || $item[$k] === null || $item[$k] === '') {
                unset($item[$k]);
            }
        }
        if ($includePrivate) {
            $item['sellerDocument'] = $r['seller_document'] !== null ? (string) $r['seller_document'] : '';
            $item['moderationNotes'] = $r['moderation_notes'] !== null ? (string) $r['moderation_notes'] : '';
            $item['moderatedBy'] = $r['moderated_by'] !== null ? (string) $r['moderated_by'] : '';
            $item['reports'] = !empty($r['reports_json']) ? (json_decode((string) $r['reports_json'], true) ?: []) : [];
        } else {
            // Nunca expõe CPF/CNPJ nem notas internas de moderação na API pública
            $item['reports'] = [];
        }
        return $item;
    };

    // Denúncia pública anti-golpe: POST /api/classificados/{id}/denunciar
    if ($method === 'POST' && $subResource && ($segments[2] ?? '') === 'denunciar') {
        $targetId = $subResource;
        $b = readJsonBody();
        $reason = trim(substr((string) ($b['reason'] ?? ''), 0, 160));
        $details = trim(substr((string) ($b['details'] ?? ''), 0, 500));
        if ($reason === '') {
            jsonResponse(400, ['error' => 'Selecione o motivo da denúncia.']);
        }
        $stmt = $pdo->prepare('SELECT * FROM classified_listings WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $targetId]);
        $existing = $stmt->fetch();
        if (!$existing) {
            jsonResponse(404, ['error' => 'Anúncio não encontrado.']);
        }
        $reports = !empty($existing['reports_json']) ? (json_decode((string) $existing['reports_json'], true) ?: []) : [];
        $reporterIpHash = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown') . '|fortnews-report|' . $targetId);
        foreach ($reports as $repItem) {
            if (is_array($repItem) && ($repItem['ipHash'] ?? '') === $reporterIpHash) {
                jsonResponse(200, [
                    'ok' => true,
                    'duplicate' => true,
                    'reportCount' => (int) $existing['report_count'],
                    'quarantined' => ((string) $existing['status']) === 'Quarentena Anti-Golpe',
                ]);
            }
        }
        $reports[] = [
            'id' => 'rep-' . time() . '-' . bin2hex(random_bytes(3)),
            'reason' => $reason,
            'details' => $details,
            'ipHash' => $reporterIpHash,
            'createdAt' => date('d/m/Y · H:i'),
        ];
        $newCount = (int) $existing['report_count'] + 1;
        $newStatus = $newCount >= 3 ? 'Quarentena Anti-Golpe' : (string) $existing['status'];
        $upd = $pdo->prepare(
            'UPDATE classified_listings SET report_count = :cnt, reports_json = :reps, status = :st, updated_at_label = :upd WHERE id = :id'
        );
        $upd->execute([
            ':cnt' => $newCount,
            ':reps' => json_encode($reports, JSON_UNESCAPED_UNICODE),
            ':st' => $newStatus,
            ':upd' => date('d/m/Y · H:i'),
            ':id' => $targetId,
        ]);
        jsonResponse(200, [
            'ok' => true,
            'reportCount' => $newCount,
            'quarantined' => $newCount >= 3,
        ]);
    }

    // Listagem (pública = somente publicados e sem PII; admin = todos com moderação)
    if ($method === 'GET') {
        $isAdminScope = ($_GET['scope'] ?? '') === 'admin';
        if ($isAdminScope) {
            requireAuth($pdo);
            $rows = $pdo->query(
                'SELECT * FROM classified_listings ORDER BY featured DESC, created_ts DESC LIMIT 300'
            )->fetchAll();
            jsonResponse(200, ['items' => array_map(fn($r) => $formatClassified($r, true), $rows)]);
        } else {
            $stmt = $pdo->prepare(
                "SELECT * FROM classified_listings WHERE status = 'Publicado' ORDER BY featured DESC, created_ts DESC LIMIT 200"
            );
            $stmt->execute();
            $rows = $stmt->fetchAll();
            jsonResponse(200, ['items' => array_map(fn($r) => $formatClassified($r, false), $rows)]);
        }
    }

    // Criação de anúncio (público entra SEMPRE em 'Aguardando Moderação'; admin pode publicar direto)
    if ($method === 'POST') {
        $b = readJsonBody();
        $isAdminCreate = ($_GET['scope'] ?? '') === 'admin';
        $authUser = $isAdminCreate ? requireAuth($pdo) : null;

        // Honeypot anti-bot para envios públicos
        if (!$isAdminCreate && trim((string) ($b['websiteHp'] ?? '')) !== '') {
            jsonResponse(400, ['error' => 'Envio bloqueado pela proteção anti-spam.']);
        }

        $ipRaw = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
        $ipHash = hash('sha256', $ipRaw . '|fortnews-classificados');

        if (!$isAdminCreate) {
            $rlStmt = $pdo->prepare(
                'SELECT COUNT(*) FROM classified_listings WHERE submitter_ip_hash = :ip AND created_ts >= (NOW() - INTERVAL 1 HOUR)'
            );
            $rlStmt->execute([':ip' => $ipHash]);
            if ((int) $rlStmt->fetchColumn() >= 6) {
                jsonResponse(429, ['error' => 'Limite temporário de anúncios atingido. Aguarde alguns minutos antes de enviar outro.']);
            }
        }

        $title = trim(substr((string) ($b['title'] ?? ''), 0, 180));
        $description = trim(substr((string) ($b['description'] ?? ''), 0, 3000));
        $category = (string) ($b['category'] ?? 'Feira do Rolo');
        if (!in_array($category, $allowedCategories, true)) {
            $category = 'Feira do Rolo';
        }
        $city = trim(substr((string) ($b['city'] ?? 'Franco da Rocha'), 0, 80));
        $neighborhood = trim(substr((string) ($b['neighborhood'] ?? ''), 0, 120));
        $sellerName = trim(substr((string) ($b['sellerName'] ?? ''), 0, 140));
        $sellerPhone = trim(substr((string) ($b['sellerPhone'] ?? ''), 0, 40));

        if ($title === '' || strlen($description) < 12 || $sellerName === '' || $sellerPhone === '') {
            jsonResponse(400, ['error' => 'Preencha título, descrição completa, nome e WhatsApp do anunciante.']);
        }

        $docInfo = $validateBrDoc((string) ($b['sellerDocument'] ?? ''));
        if (!$isAdminCreate && !$docInfo['valid']) {
            jsonResponse(400, ['error' => 'Informe um CPF ou CNPJ válido para proteção anti-golpe (mantido em sigilo na moderação).']);
        }

        $riskFlags = is_array($b['riskFlags'] ?? null) ? array_values(array_slice(array_map('strval', $b['riskFlags']), 0, 10)) : [];
        $combined = mb_strtolower($title . ' ' . $description, 'UTF-8');
        if (preg_match('/(sinal\s+(via\s+)?pix|pix\s+adiantad|dep[oó]sito\s+antecipad|c[oó]digo\s+(de\s+)?(sms|whatsapp)|urubu\s+do\s+pix)/u', $combined)) {
            $riskFlags[] = 'Padrão de golpe financeiro detectado pelo servidor';
        }
        if (preg_match('#(bit\.ly|tinyurl\.com|cutt\.ly|t\.me/|shorturl\.at)#i', $combined)) {
            $riskFlags[] = 'Link encurtado ou redirecionamento suspeito detectado pelo servidor';
        }
        if (preg_match('/(n[aã]o\s+fale\s+o\s+valor|meu\s+primo\s+vai\s+ver|intermedi[aá]rio\s+vai\s+buscar)/u', $combined)) {
            $riskFlags[] = 'Possível golpe do falso intermediário detectado pelo servidor';
        }
        $riskFlags = array_values(array_unique($riskFlags));
        $riskLevel = count($riskFlags) >= 2 ? 'Alto Risco' : (count($riskFlags) === 1 ? 'Atenção' : 'Baixo');

        $id = 'cls-' . time() . '-' . bin2hex(random_bytes(3));
        $code = 'CL-' . random_int(2000, 9999);
        $nowLabel = date('d/m/Y · H:i');

        $status = $isAdminCreate && in_array((string) ($b['status'] ?? ''), $allowedStatuses, true)
            ? (string) $b['status']
            : 'Aguardando Moderação';
        $trustLevel = $isAdminCreate && in_array((string) ($b['trustLevel'] ?? ''), $allowedTrust, true)
            ? (string) $b['trustLevel']
            : 'Moderado';
        $featured = $isAdminCreate && !empty($b['featured']) ? 1 : 0;

        $priceVal = isset($b['price']) && is_numeric($b['price']) && (float) $b['price'] > 0
            ? (float) $b['price']
            : null;
        $realEstateJson = is_array($b['realEstate'] ?? null)
            ? json_encode($b['realEstate'], JSON_UNESCAPED_UNICODE)
            : null;

        $ins = $pdo->prepare(
            'INSERT INTO classified_listings (
                id, code, title, category, negotiation_type, price, price_label,
                accepts_trade, trade_interest, item_condition, city, neighborhood,
                description, image_url, real_estate_json, seller_name, seller_phone,
                seller_document, seller_document_masked, seller_document_valid,
                seller_type, trust_level, featured, status, risk_level, risk_flags_json,
                report_count, reports_json, moderation_notes, moderated_by,
                submitter_ip_hash, created_at_label
            ) VALUES (
                :id, :code, :title, :category, :negotiation_type, :price, :price_label,
                :accepts_trade, :trade_interest, :item_condition, :city, :neighborhood,
                :description, :image_url, :real_estate_json, :seller_name, :seller_phone,
                :seller_document, :seller_document_masked, :seller_document_valid,
                :seller_type, :trust_level, :featured, :status, :risk_level, :risk_flags_json,
                0, :reports_json, :moderation_notes, :moderated_by,
                :submitter_ip_hash, :created_at_label
            )'
        );
        $ins->execute([
            ':id' => $id,
            ':code' => $code,
            ':title' => $title,
            ':category' => $category,
            ':negotiation_type' => substr((string) ($b['negotiationType'] ?? 'Venda'), 0, 40),
            ':price' => $priceVal,
            ':price_label' => isset($b['priceLabel']) ? substr((string) $b['priceLabel'], 0, 40) : null,
            ':accepts_trade' => !empty($b['acceptsTrade']) ? 1 : 0,
            ':trade_interest' => isset($b['tradeInterest']) ? substr((string) $b['tradeInterest'], 0, 240) : null,
            ':item_condition' => isset($b['itemCondition']) ? substr((string) $b['itemCondition'], 0, 30) : null,
            ':city' => $city,
            ':neighborhood' => $neighborhood,
            ':description' => $description,
            ':image_url' => $sanitizeSafeImage(isset($b['imageUrl']) ? (string) $b['imageUrl'] : null),
            ':real_estate_json' => $realEstateJson,
            ':seller_name' => $sellerName,
            ':seller_phone' => $sellerPhone,
            ':seller_document' => $docInfo['digits'] !== '' ? $docInfo['digits'] : null,
            ':seller_document_masked' => $docInfo['masked'],
            ':seller_document_valid' => $docInfo['valid'] ? 1 : 0,
            ':seller_type' => substr((string) ($b['sellerType'] ?? 'Particular'), 0, 50),
            ':trust_level' => $trustLevel,
            ':featured' => $featured,
            ':status' => $status,
            ':risk_level' => $riskLevel,
            ':risk_flags_json' => json_encode($riskFlags, JSON_UNESCAPED_UNICODE),
            ':reports_json' => '[]',
            ':moderation_notes' => $isAdminCreate ? trim((string) ($b['moderationNotes'] ?? '')) : null,
            ':moderated_by' => $authUser ? (string) ($authUser['name'] ?? 'Equipe FortNews') : null,
            ':submitter_ip_hash' => $ipHash,
            ':created_at_label' => $nowLabel,
        ]);

        $stmt = $pdo->prepare('SELECT * FROM classified_listings WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $saved = $stmt->fetch();
        jsonResponse(201, [
            'ok' => true,
            'item' => $saved ? $formatClassified($saved, $isAdminCreate) : ['id' => $id, 'code' => $code, 'status' => $status],
        ]);
    }

    // Edição, Moderação e Exclusão — estritamente autenticadas no CRM
    $authUser = requireAuth($pdo);

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        $b = readJsonBody();
        $fields = [];
        $params = [':id' => $itemId, ':upd' => date('d/m/Y · H:i')];

        if (isset($b['title'])) {
            $fields[] = 'title = :title';
            $params[':title'] = trim(substr((string) $b['title'], 0, 180));
        }
        if (isset($b['category']) && in_array((string) $b['category'], $allowedCategories, true)) {
            $fields[] = 'category = :category';
            $params[':category'] = (string) $b['category'];
        }
        if (isset($b['negotiationType'])) {
            $fields[] = 'negotiation_type = :negotiation_type';
            $params[':negotiation_type'] = substr((string) $b['negotiationType'], 0, 40);
        }
        if (array_key_exists('price', $b)) {
            $fields[] = 'price = :price';
            $params[':price'] = is_numeric($b['price']) && (float) $b['price'] > 0 ? (float) $b['price'] : null;
        }
        if (array_key_exists('priceLabel', $b)) {
            $fields[] = 'price_label = :price_label';
            $params[':price_label'] = $b['priceLabel'] !== null ? substr((string) $b['priceLabel'], 0, 40) : null;
        }
        if (isset($b['city'])) {
            $fields[] = 'city = :city';
            $params[':city'] = substr((string) $b['city'], 0, 80);
        }
        if (isset($b['neighborhood'])) {
            $fields[] = 'neighborhood = :neighborhood';
            $params[':neighborhood'] = substr((string) $b['neighborhood'], 0, 120);
        }
        if (isset($b['description'])) {
            $fields[] = 'description = :description';
            $params[':description'] = substr((string) $b['description'], 0, 3000);
        }
        if (array_key_exists('imageUrl', $b)) {
            $fields[] = 'image_url = :image_url';
            $params[':image_url'] = $sanitizeSafeImage($b['imageUrl'] !== null ? (string) $b['imageUrl'] : null);
        }
        if (array_key_exists('realEstate', $b)) {
            $fields[] = 'real_estate_json = :real_estate_json';
            $params[':real_estate_json'] = is_array($b['realEstate']) ? json_encode($b['realEstate'], JSON_UNESCAPED_UNICODE) : null;
        }
        if (isset($b['status']) && in_array((string) $b['status'], $allowedStatuses, true)) {
            $fields[] = 'status = :status';
            $params[':status'] = (string) $b['status'];
            $fields[] = 'moderated_by = :moderated_by';
            $params[':moderated_by'] = (string) ($b['moderatedBy'] ?? ($authUser['name'] ?? 'Moderação FortNews'));
        }
        if (isset($b['trustLevel']) && in_array((string) $b['trustLevel'], $allowedTrust, true)) {
            $fields[] = 'trust_level = :trust_level';
            $params[':trust_level'] = (string) $b['trustLevel'];
        }
        if (array_key_exists('featured', $b)) {
            $fields[] = 'featured = :featured';
            $params[':featured'] = !empty($b['featured']) ? 1 : 0;
        }
        if (array_key_exists('moderationNotes', $b)) {
            $fields[] = 'moderation_notes = :moderation_notes';
            $params[':moderation_notes'] = substr((string) $b['moderationNotes'], 0, 1000);
        }
        if (array_key_exists('reportCount', $b)) {
            $fields[] = 'report_count = :report_count';
            $params[':report_count'] = max(0, (int) $b['reportCount']);
        }

        if (count($fields) > 0) {
            $fields[] = 'updated_at_label = :upd';
            $sql = 'UPDATE classified_listings SET ' . implode(', ', $fields) . ' WHERE id = :id';
            $upd = $pdo->prepare($sql);
            $upd->execute($params);
        }

        $stmt = $pdo->prepare('SELECT * FROM classified_listings WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $saved = $stmt->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? $formatClassified($saved, true) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        $stmt = $pdo->prepare('DELETE FROM classified_listings WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 11C. Troféu Melhores do Ano (/api/awards) — Cadastro, Votação Anti-Duplicidade & Super Admin
// ----------------------------------------------------------------------------
if ($resource === 'awards') {
    $pdo = getPdo($config);

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS award_config (
            id VARCHAR(40) NOT NULL PRIMARY KEY,
            edition_year INT NOT NULL DEFAULT 2026,
            title VARCHAR(180) NOT NULL,
            subtitle TEXT NOT NULL,
            voting_open TINYINT(1) NOT NULL DEFAULT 1,
            registration_open TINYINT(1) NOT NULL DEFAULT 1,
            auto_approve_registrations TINYINT(1) NOT NULL DEFAULT 0,
            require_email_verification TINYINT(1) NOT NULL DEFAULT 0,
            registration_deadline VARCHAR(20) NOT NULL DEFAULT '2026-12-28',
            voting_deadline VARCHAR(20) NOT NULL DEFAULT '2027-01-20',
            ceremony_date VARCHAR(20) NOT NULL DEFAULT '2027-02-06',
            ceremony_location VARCHAR(220) NOT NULL DEFAULT '',
            rules_summary TEXT NOT NULL,
            updated_at_label VARCHAR(40) NOT NULL DEFAULT '',
            updated_ts TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS award_categories (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            slug VARCHAR(120) NOT NULL,
            description VARCHAR(255) DEFAULT NULL,
            active TINYINT(1) NOT NULL DEFAULT 1,
            display_order INT NOT NULL DEFAULT 1,
            created_ts TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_award_cat_order (active, display_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS award_nominees (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            category_id VARCHAR(64) NOT NULL,
            company_name VARCHAR(180) NOT NULL,
            city VARCHAR(80) NOT NULL,
            neighborhood VARCHAR(120) DEFAULT NULL,
            responsible_name VARCHAR(140) NOT NULL,
            whatsapp VARCHAR(40) NOT NULL,
            email VARCHAR(160) DEFAULT NULL,
            instagram VARCHAR(120) DEFAULT NULL,
            cnpj VARCHAR(32) DEFAULT NULL,
            description TEXT NOT NULL,
            logo_url MEDIUMTEXT DEFAULT NULL,
            status VARCHAR(32) NOT NULL DEFAULT 'Pendente',
            votes_count INT NOT NULL DEFAULT 0,
            submitter_ip_hash VARCHAR(64) DEFAULT NULL,
            created_at_label VARCHAR(40) NOT NULL,
            approved_at_label VARCHAR(40) DEFAULT NULL,
            created_ts TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_award_nom_cat_status (category_id, status),
            INDEX idx_award_nom_votes (votes_count DESC)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS award_votes (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            category_id VARCHAR(64) NOT NULL,
            nominee_id VARCHAR(64) NOT NULL,
            voter_name VARCHAR(140) NOT NULL,
            whatsapp_normalized VARCHAR(24) NOT NULL,
            whatsapp_masked VARCHAR(32) NOT NULL,
            whatsapp_hash CHAR(64) NOT NULL,
            email_masked VARCHAR(120) DEFAULT NULL,
            city VARCHAR(80) DEFAULT NULL,
            device_fingerprint VARCHAR(140) NOT NULL,
            device_hash CHAR(64) NOT NULL,
            ip_hash CHAR(64) NOT NULL,
            verification_method VARCHAR(40) NOT NULL DEFAULT 'WhatsApp + Código',
            created_at_label VARCHAR(40) NOT NULL,
            created_ts TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_vote_wa_cat (category_id, whatsapp_hash),
            UNIQUE KEY uniq_vote_dev_cat (category_id, device_hash),
            INDEX idx_award_votes_nominee (nominee_id),
            INDEX idx_award_votes_ip (category_id, ip_hash, created_ts)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS award_otp_challenges (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            category_id VARCHAR(64) NOT NULL,
            nominee_id VARCHAR(64) NOT NULL,
            voter_name VARCHAR(140) NOT NULL,
            whatsapp_normalized VARCHAR(24) NOT NULL,
            whatsapp_masked VARCHAR(32) NOT NULL,
            whatsapp_hash CHAR(64) NOT NULL,
            email_masked VARCHAR(120) DEFAULT NULL,
            city VARCHAR(80) DEFAULT NULL,
            device_fingerprint VARCHAR(140) NOT NULL,
            device_hash CHAR(64) NOT NULL,
            ip_hash CHAR(64) NOT NULL,
            code_hash CHAR(64) NOT NULL,
            attempts INT NOT NULL DEFAULT 0,
            used TINYINT(1) NOT NULL DEFAULT 0,
            expires_at DATETIME NOT NULL,
            created_ts TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_award_otp_exp (expires_at),
            INDEX idx_award_otp_wa (category_id, whatsapp_hash)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    // Seed inicial idempotente de configuração e categorias padrão
    $cfgCount = (int) $pdo->query("SELECT COUNT(*) FROM award_config")->fetchColumn();
    if ($cfgCount === 0) {
        $seedCfg = $pdo->prepare(
            'INSERT IGNORE INTO award_config (
                id, edition_year, title, subtitle, voting_open, registration_open,
                auto_approve_registrations, require_email_verification,
                registration_deadline, voting_deadline, ceremony_date, ceremony_location,
                rules_summary, updated_at_label
            ) VALUES (
                :id, :yr, :title, :sub, 1, 1, 0, 0, :rdead, :vdead, :cdate, :cloc, :rules, :upd
            )'
        );
        $seedCfg->execute([
            ':id' => 'default',
            ':yr' => 2026,
            ':title' => 'Troféu Melhores do Ano CIMBAJU',
            ':sub' => 'Premiação oficial do Grupo FortMídia e Portal Jornal FortNews com votação auditada por WhatsApp, trava anti-duplicidade e gráfico em tempo real.',
            ':rdead' => '2026-12-28',
            ':vdead' => '2027-01-20',
            ':cdate' => '2027-02-06',
            ':cloc' => 'Espaço Corporativo FortMídia · Franco da Rocha / CIMBAJU',
            ':rules' => 'Cada participante pode registrar apenas 1 (um) voto por categoria, mediante validação via WhatsApp com código único de confirmação e bloqueio por dispositivo.',
            ':upd' => date('d/m/Y · H:i'),
        ]);
    }

    $catCount = (int) $pdo->query("SELECT COUNT(*) FROM award_categories")->fetchColumn();
    if ($catCount === 0) {
        $defaultCats = [
            ['cat-imobiliaria', 'Imobiliária', 'imobiliaria', 'Imobiliárias, corretores e loteadoras de destaque regional', 1],
            ['cat-construtora', 'Construtora', 'construtora', 'Construtoras, incorporadoras e engenharia civil', 2],
            ['cat-supermercado', 'Supermercado', 'supermercado', 'Redes de supermercados, atacarejos e mercados de bairro', 3],
            ['cat-veterinaria', 'Clínica Veterinária', 'clinica-veterinaria', 'Clínicas veterinárias, hospitais pet e pet shops', 4],
            ['cat-escola', 'Escola', 'escola', 'Escolas particulares, colégios técnicos e ensino infantil', 5],
            ['cat-magazine', 'Magazine', 'magazine', 'Lojas de departamentos, móveis, eletro e magazines', 6],
            ['cat-odonto', 'Clínica de Odonto', 'clinica-de-odonto', 'Clínicas odontológicas, ortodontia e implantodontia', 7],
            ['cat-estetica', 'Estética', 'estetica', 'Clínicas de estética avançada, harmonização e bem-estar', 8],
            ['cat-salao', 'Salão de Beleza', 'salao-de-beleza', 'Salões de beleza, barbearias e visagismo', 9],
            ['cat-oficina', 'Oficina Mecânica', 'oficina-mecanica', 'Oficinas mecânicas, funilaria e centros automotivos', 10],
            ['cat-fastfood', 'Fastfood', 'fastfood', 'Hamburguerias, lanchonetes e redes de alimentação rápida', 11],
            ['cat-lojas', 'Lojas', 'lojas', 'Comércio varejista, moda, calçados e acessórios', 12],
            ['cat-academia', 'Academia', 'academia', 'Academias, estúdios fitness, cross e treinamento funcional', 13],
            ['cat-restaurante', 'Restaurante & Pizzaria', 'restaurante-pizzaria', 'Restaurantes, churrascarias e pizzarias da região', 14],
            ['cat-farmacia', 'Farmácia & Drogaria', 'farmacia-drogaria', 'Farmácias, drogarias e manipulação', 15],
        ];
        $insCat = $pdo->prepare(
            'INSERT IGNORE INTO award_categories (id, name, slug, description, active, display_order)
             VALUES (:id, :name, :slug, :desc, 1, :ord)'
        );
        foreach ($defaultCats as $dc) {
            $insCat->execute([
                ':id' => $dc[0],
                ':name' => $dc[1],
                ':slug' => $dc[2],
                ':desc' => $dc[3],
                ':ord' => $dc[4],
            ]);
        }
    }

    $awardsSecret = (string) ($config['awards_hmac_secret'] ?? '');
    if ($awardsSecret === '') {
        $awardsSecret = hash('sha256', (string) ($config['db_name'] ?? 'fortmidia') . '|fortmidia-awards-secret-v1');
    }

    $normalizeWa = static function (string $raw): array {
        $digits = preg_replace('/\D/', '', $raw) ?: '';
        if (str_starts_with($digits, '55') && strlen($digits) >= 12) {
            $digits = substr($digits, 2);
        }
        $len = strlen($digits);
        if ($len < 10 || $len > 11) {
            return ['valid' => false, 'digits' => $digits, 'formatted' => $raw, 'masked' => '', 'error' => 'Informe um WhatsApp válido com DDD + número (10 ou 11 dígitos).'];
        }
        $ddd = (int) substr($digits, 0, 2);
        if ($ddd < 11 || $ddd > 99) {
            return ['valid' => false, 'digits' => $digits, 'formatted' => $raw, 'masked' => '', 'error' => 'DDD inválido para o WhatsApp informado.'];
        }
        if (preg_match('/^(\d)\1+$/', $digits) || preg_match('/^(\d)\1+$/', substr($digits, 2))) {
            return ['valid' => false, 'digits' => $digits, 'formatted' => $raw, 'masked' => '', 'error' => 'Número de WhatsApp inválido.'];
        }
        if ($len === 11 && $digits[2] !== '9') {
            return ['valid' => false, 'digits' => $digits, 'formatted' => $raw, 'masked' => '', 'error' => 'Para celular com 11 dígitos, o número após o DDD deve começar com 9.'];
        }
        $formatted = $len === 11
            ? '(' . substr($digits, 0, 2) . ') ' . substr($digits, 2, 5) . '-' . substr($digits, 7)
            : '(' . substr($digits, 0, 2) . ') ' . substr($digits, 2, 4) . '-' . substr($digits, 6);
        $masked = '(' . substr($digits, 0, 2) . ') *****-' . substr($digits, -4);
        return ['valid' => true, 'digits' => $digits, 'formatted' => $formatted, 'masked' => $masked];
    };

    $sanitizeAwardImage = static function (?string $url): ?string {
        $u = trim((string) $url);
        if ($u === '') return null;
        if (str_starts_with($u, '/') && !str_starts_with($u, '//')) return substr($u, 0, 500);
        if (preg_match('#^data:image/(jpeg|jpg|png|webp|gif|svg\+xml);base64,#i', $u)) {
            return strlen($u) <= 240000 ? $u : null;
        }
        if (preg_match('#^https?://#i', $u)) return substr($u, 0, 1000);
        return null;
    };

    $formatAwardConfig = static function (array $r): array {
        return [
            'editionYear' => (int) ($r['edition_year'] ?? 2026),
            'title' => (string) ($r['title'] ?? 'Troféu Melhores do Ano CIMBAJU'),
            'subtitle' => (string) ($r['subtitle'] ?? ''),
            'votingOpen' => (bool) ($r['voting_open'] ?? true),
            'registrationOpen' => (bool) ($r['registration_open'] ?? true),
            'autoApproveRegistrations' => (bool) ($r['auto_approve_registrations'] ?? false),
            'requireEmailVerification' => (bool) ($r['require_email_verification'] ?? false),
            'registrationDeadline' => (string) ($r['registration_deadline'] ?? '2026-12-28'),
            'votingDeadline' => (string) ($r['voting_deadline'] ?? '2027-01-20'),
            'ceremonyDate' => (string) ($r['ceremony_date'] ?? '2027-02-06'),
            'ceremonyLocation' => (string) ($r['ceremony_location'] ?? ''),
            'rulesSummary' => (string) ($r['rules_summary'] ?? ''),
            'updatedAt' => (string) ($r['updated_at_label'] ?? date('d/m/Y · H:i')),
        ];
    };

    $formatAwardCategory = static function (array $r): array {
        return [
            'id' => (string) $r['id'],
            'name' => (string) $r['name'],
            'slug' => (string) $r['slug'],
            'description' => $r['description'] !== null ? (string) $r['description'] : '',
            'active' => (bool) $r['active'],
            'displayOrder' => (int) $r['display_order'],
        ];
    };

    $formatAwardNominee = static function (array $r, bool $includePrivate): array {
        $out = [
            'id' => (string) $r['id'],
            'categoryId' => (string) $r['category_id'],
            'companyName' => (string) $r['company_name'],
            'city' => (string) $r['city'],
            'neighborhood' => $r['neighborhood'] !== null ? (string) $r['neighborhood'] : '',
            'responsibleName' => $includePrivate ? (string) $r['responsible_name'] : '',
            'whatsapp' => $includePrivate ? (string) $r['whatsapp'] : '',
            'instagram' => $r['instagram'] !== null ? (string) $r['instagram'] : '',
            'description' => (string) $r['description'],
            'logoUrl' => $r['logo_url'] !== null ? (string) $r['logo_url'] : '',
            'status' => (string) $r['status'],
            'votesCount' => (int) ($r['votes_count'] ?? 0),
            'createdAt' => (string) $r['created_at_label'],
            'approvedAt' => $r['approved_at_label'] !== null ? (string) $r['approved_at_label'] : null,
        ];
        if ($includePrivate) {
            $out['email'] = $r['email'] !== null ? (string) $r['email'] : '';
            $out['cnpj'] = $r['cnpj'] !== null ? (string) $r['cnpj'] : '';
        }
        return $out;
    };

    $formatAwardVote = static function (array $r, bool $isSuperAdmin): array {
        $out = [
            'id' => (string) $r['id'],
            'categoryId' => (string) $r['category_id'],
            'nomineeId' => (string) $r['nominee_id'],
            'voterName' => (string) $r['voter_name'],
            'whatsappMasked' => (string) $r['whatsapp_masked'],
            'emailMasked' => $r['email_masked'] !== null ? (string) $r['email_masked'] : '',
            'city' => $r['city'] !== null ? (string) $r['city'] : '',
            'deviceFingerprint' => substr((string) $r['device_fingerprint'], 0, 20),
            'verificationMethod' => (string) $r['verification_method'],
            'createdAt' => (string) $r['created_at_label'],
        ];
        if ($isSuperAdmin) {
            $out['whatsappNormalized'] = (string) $r['whatsapp_normalized'];
        }
        return $out;
    };

    // GET /api/awards (público ou ?scope=admin)
    if ($method === 'GET' && ($subResource === null || $subResource === '')) {
        $isAdminScope = ($_GET['scope'] ?? '') === 'admin';
        $authUser = $isAdminScope ? requireAuth($pdo) : null;
        $isSuperAdmin = $authUser !== null && (int) ($authUser['hierarchyLevel'] ?? 99) === 1;

        $cfgRow = $pdo->query("SELECT * FROM award_config WHERE id = 'default' LIMIT 1")->fetch();
        $catRows = $isAdminScope
            ? $pdo->query('SELECT * FROM award_categories ORDER BY display_order ASC, name ASC')->fetchAll()
            : $pdo->query('SELECT * FROM award_categories WHERE active = 1 ORDER BY display_order ASC, name ASC')->fetchAll();

        if ($isAdminScope) {
            $nomRows = $pdo->query('SELECT * FROM award_nominees ORDER BY votes_count DESC, created_ts DESC LIMIT 600')->fetchAll();
            $voteRows = $pdo->query('SELECT * FROM award_votes ORDER BY created_ts DESC LIMIT 500')->fetchAll();
            jsonResponse(200, [
                'config' => $cfgRow ? $formatAwardConfig($cfgRow) : null,
                'categories' => array_map($formatAwardCategory, $catRows),
                'nominees' => array_map(fn($r) => $formatAwardNominee($r, true), $nomRows),
                'votes' => array_map(fn($r) => $formatAwardVote($r, $isSuperAdmin), $voteRows),
                'serverTime' => date('H:i:s'),
            ]);
        } else {
            $nomStmt = $pdo->prepare("SELECT * FROM award_nominees WHERE status = 'Aprovada' ORDER BY votes_count DESC, company_name ASC LIMIT 500");
            $nomStmt->execute();
            $nomRows = $nomStmt->fetchAll();
            jsonResponse(200, [
                'config' => $cfgRow ? $formatAwardConfig($cfgRow) : null,
                'categories' => array_map($formatAwardCategory, $catRows),
                'nominees' => array_map(fn($r) => $formatAwardNominee($r, false), $nomRows),
                'serverTime' => date('H:i:s'),
            ]);
        }
    }

    // PUT /api/awards/config (Admin / Super Admin)
    if (($method === 'PUT' || $method === 'PATCH') && $subResource === 'config') {
        requireAdmin($pdo);
        $b = readJsonBody();
        $upd = $pdo->prepare(
            'UPDATE award_config SET
                edition_year = COALESCE(:yr, edition_year),
                title = COALESCE(:title, title),
                subtitle = COALESCE(:sub, subtitle),
                voting_open = COALESCE(:vo, voting_open),
                registration_open = COALESCE(:ro, registration_open),
                auto_approve_registrations = COALESCE(:aa, auto_approve_registrations),
                require_email_verification = COALESCE(:rev, require_email_verification),
                registration_deadline = COALESCE(:rdead, registration_deadline),
                voting_deadline = COALESCE(:vdead, voting_deadline),
                ceremony_date = COALESCE(:cdate, ceremony_date),
                ceremony_location = COALESCE(:cloc, ceremony_location),
                rules_summary = COALESCE(:rules, rules_summary),
                updated_at_label = :upd
             WHERE id = :id'
        );
        $upd->execute([
            ':yr' => isset($b['editionYear']) ? (int) $b['editionYear'] : null,
            ':title' => isset($b['title']) ? substr(trim((string) $b['title']), 0, 180) : null,
            ':sub' => isset($b['subtitle']) ? substr(trim((string) $b['subtitle']), 0, 1000) : null,
            ':vo' => array_key_exists('votingOpen', $b) ? (!empty($b['votingOpen']) ? 1 : 0) : null,
            ':ro' => array_key_exists('registrationOpen', $b) ? (!empty($b['registrationOpen']) ? 1 : 0) : null,
            ':aa' => array_key_exists('autoApproveRegistrations', $b) ? (!empty($b['autoApproveRegistrations']) ? 1 : 0) : null,
            ':rev' => array_key_exists('requireEmailVerification', $b) ? (!empty($b['requireEmailVerification']) ? 1 : 0) : null,
            ':rdead' => isset($b['registrationDeadline']) ? substr(trim((string) $b['registrationDeadline']), 0, 20) : null,
            ':vdead' => isset($b['votingDeadline']) ? substr(trim((string) $b['votingDeadline']), 0, 20) : null,
            ':cdate' => isset($b['ceremonyDate']) ? substr(trim((string) $b['ceremonyDate']), 0, 20) : null,
            ':cloc' => isset($b['ceremonyLocation']) ? substr(trim((string) $b['ceremonyLocation']), 0, 220) : null,
            ':rules' => isset($b['rulesSummary']) ? substr(trim((string) $b['rulesSummary']), 0, 2000) : null,
            ':upd' => date('d/m/Y · H:i'),
            ':id' => 'default',
        ]);
        $cfgRow = $pdo->query("SELECT * FROM award_config WHERE id = 'default' LIMIT 1")->fetch();
        jsonResponse(200, ['ok' => true, 'config' => $cfgRow ? $formatAwardConfig($cfgRow) : null]);
    }

    // Categorias CRUD (/api/awards/categories)
    if ($subResource === 'categories') {
        if ($method === 'POST') {
            requireAdmin($pdo);
            $b = readJsonBody();
            $name = trim(substr((string) ($b['name'] ?? ''), 0, 120));
            if ($name === '') {
                jsonResponse(400, ['error' => 'Informe o nome da categoria.']);
            }
            $id = trim(substr((string) ($b['id'] ?? ('cat-' . bin2hex(random_bytes(4)))), 0, 64));
            $slug = trim(preg_replace('/[^a-z0-9-]+/', '-', normalizeSimpleLogin($name)) ?? 'categoria', '-');
            $ord = (int) ($b['displayOrder'] ?? ((int) $pdo->query('SELECT COALESCE(MAX(display_order), 0) FROM award_categories')->fetchColumn() + 1));
            $ins = $pdo->prepare(
                'INSERT INTO award_categories (id, name, slug, description, active, display_order)
                 VALUES (:id, :name, :slug, :desc, :act, :ord)'
            );
            $ins->execute([
                ':id' => $id,
                ':name' => $name,
                ':slug' => $slug ?: 'categoria',
                ':desc' => substr(trim((string) ($b['description'] ?? '')), 0, 255),
                ':act' => array_key_exists('active', $b) ? (!empty($b['active']) ? 1 : 0) : 1,
                ':ord' => $ord,
            ]);
            $stmt = $pdo->prepare('SELECT * FROM award_categories WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $id]);
            $row = $stmt->fetch();
            jsonResponse(201, ['ok' => true, 'item' => $row ? $formatAwardCategory($row) : null]);
        }

        if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
            requireAdmin($pdo);
            $b = readJsonBody();
            $fields = [];
            $params = [':id' => $itemId];
            if (isset($b['name'])) {
                $fields[] = 'name = :name';
                $params[':name'] = trim(substr((string) $b['name'], 0, 120));
            }
            if (isset($b['description'])) {
                $fields[] = 'description = :desc';
                $params[':desc'] = trim(substr((string) $b['description'], 0, 255));
            }
            if (array_key_exists('active', $b)) {
                $fields[] = 'active = :act';
                $params[':act'] = !empty($b['active']) ? 1 : 0;
            }
            if (isset($b['displayOrder'])) {
                $fields[] = 'display_order = :ord';
                $params[':ord'] = (int) $b['displayOrder'];
            }
            if ($fields !== []) {
                $upd = $pdo->prepare('UPDATE award_categories SET ' . implode(', ', $fields) . ' WHERE id = :id');
                $upd->execute($params);
            }
            $stmt = $pdo->prepare('SELECT * FROM award_categories WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $row = $stmt->fetch();
            jsonResponse(200, ['ok' => true, 'item' => $row ? $formatAwardCategory($row) : null]);
        }

        if ($method === 'DELETE' && $itemId) {
            requireSuperAdmin($pdo, 'Apenas o Super Admin pode excluir categorias do Troféu Melhores do Ano.');
            $del = $pdo->prepare('DELETE FROM award_categories WHERE id = :id');
            $del->execute([':id' => $itemId]);
            jsonResponse(200, ['ok' => true]);
        }
    }

    // Empresas / Nominees (/api/awards/nominees)
    if ($subResource === 'nominees') {
        if ($method === 'POST') {
            $isAdminCreate = ($_GET['scope'] ?? '') === 'admin';
            if ($isAdminCreate) {
                requireAuth($pdo);
            }
            $b = readJsonBody();

            if (!$isAdminCreate && trim((string) ($b['websiteHp'] ?? '')) !== '') {
                jsonResponse(400, ['error' => 'Inscrição bloqueada pela proteção anti-spam.']);
            }

            $cfgRow = $pdo->query("SELECT * FROM award_config WHERE id = 'default' LIMIT 1")->fetch();
            if (!$isAdminCreate && $cfgRow && !(bool) $cfgRow['registration_open']) {
                jsonResponse(403, ['error' => 'As inscrições de empresas para esta edição encontram-se encerradas.']);
            }

            $ipRaw = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
            $ipHash = hash('sha256', $ipRaw . '|fortmidia-awards-reg');
            if (!$isAdminCreate) {
                $rl = $pdo->prepare('SELECT COUNT(*) FROM award_nominees WHERE submitter_ip_hash = :ip AND created_ts >= (NOW() - INTERVAL 1 HOUR)');
                $rl->execute([':ip' => $ipHash]);
                if ((int) $rl->fetchColumn() >= 5) {
                    jsonResponse(429, ['error' => 'Limite temporário de cadastros por hora atingido. Aguarde alguns instantes.']);
                }
            }

            $categoryId = trim(substr((string) ($b['categoryId'] ?? ''), 0, 64));
            $companyName = trim(substr((string) ($b['companyName'] ?? ''), 0, 180));
            $city = trim(substr((string) ($b['city'] ?? 'Franco da Rocha'), 0, 80));
            $responsibleName = trim(substr((string) ($b['responsibleName'] ?? ''), 0, 140));
            $waInfo = $normalizeWa((string) ($b['whatsapp'] ?? ''));
            $description = trim(substr((string) ($b['description'] ?? ''), 0, 1500));

            if ($categoryId === '' || $companyName === '' || $responsibleName === '' || $description === '') {
                jsonResponse(400, ['error' => 'Preencha categoria, nome da empresa, responsável e descrição.']);
            }
            if (!$waInfo['valid']) {
                jsonResponse(400, ['error' => $waInfo['error']]);
            }

            // Verifica categoria ativa e duplicidade de empresa na mesma categoria
            $catCheck = $pdo->prepare('SELECT id FROM award_categories WHERE id = :cid LIMIT 1');
            $catCheck->execute([':cid' => $categoryId]);
            if (!$catCheck->fetch()) {
                jsonResponse(400, ['error' => 'Categoria selecionada não encontrada.']);
            }

            $dupCheck = $pdo->prepare('SELECT id FROM award_nominees WHERE category_id = :cid AND LOWER(company_name) = LOWER(:cname) LIMIT 1');
            $dupCheck->execute([':cid' => $categoryId, ':cname' => $companyName]);
            if ($dupCheck->fetch()) {
                jsonResponse(409, ['error' => 'Esta empresa já está cadastrada nesta categoria.']);
            }

            $autoApprove = $cfgRow && (bool) $cfgRow['auto_approve_registrations'];
            $status = $isAdminCreate
                ? (in_array((string) ($b['status'] ?? 'Aprovada'), ['Pendente', 'Aprovada', 'Rejeitada'], true) ? (string) $b['status'] : 'Aprovada')
                : ($autoApprove ? 'Aprovada' : 'Pendente');

            $id = 'nom-' . time() . '-' . bin2hex(random_bytes(3));
            $nowLabel = date('d/m/Y · H:i');

            $ins = $pdo->prepare(
                'INSERT INTO award_nominees (
                    id, category_id, company_name, city, neighborhood, responsible_name,
                    whatsapp, email, instagram, cnpj, description, logo_url,
                    status, votes_count, submitter_ip_hash, created_at_label, approved_at_label
                ) VALUES (
                    :id, :cid, :cname, :city, :neigh, :resp,
                    :wa, :email, :ig, :cnpj, :descr, :logo,
                    :st, 0, :ip, :clabel, :alabel
                )'
            );
            $ins->execute([
                ':id' => $id,
                ':cid' => $categoryId,
                ':cname' => $companyName,
                ':city' => $city,
                ':neigh' => substr(trim((string) ($b['neighborhood'] ?? '')), 0, 120),
                ':resp' => $responsibleName,
                ':wa' => $waInfo['formatted'],
                ':email' => substr(trim((string) ($b['email'] ?? '')), 0, 160),
                ':ig' => substr(trim((string) ($b['instagram'] ?? '')), 0, 120),
                ':cnpj' => substr(trim((string) ($b['cnpj'] ?? '')), 0, 32),
                ':descr' => $description,
                ':logo' => $sanitizeAwardImage(isset($b['logoUrl']) ? (string) $b['logoUrl'] : null),
                ':st' => $status,
                ':ip' => $ipHash,
                ':clabel' => $nowLabel,
                ':alabel' => $status === 'Aprovada' ? $nowLabel : null,
            ]);

            $stmt = $pdo->prepare('SELECT * FROM award_nominees WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $id]);
            $saved = $stmt->fetch();
            jsonResponse(201, [
                'ok' => true,
                'item' => $saved ? $formatAwardNominee($saved, true) : ['id' => $id, 'status' => $status],
            ]);
        }

        if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
            requireAdmin($pdo);
            $b = readJsonBody();
            $fields = [];
            $params = [':id' => $itemId];
            if (isset($b['categoryId'])) {
                $fields[] = 'category_id = :cid';
                $params[':cid'] = substr(trim((string) $b['categoryId']), 0, 64);
            }
            if (isset($b['companyName'])) {
                $fields[] = 'company_name = :cname';
                $params[':cname'] = substr(trim((string) $b['companyName']), 0, 180);
            }
            if (isset($b['city'])) {
                $fields[] = 'city = :city';
                $params[':city'] = substr(trim((string) $b['city']), 0, 80);
            }
            if (isset($b['neighborhood'])) {
                $fields[] = 'neighborhood = :neigh';
                $params[':neigh'] = substr(trim((string) $b['neighborhood']), 0, 120);
            }
            if (isset($b['responsibleName'])) {
                $fields[] = 'responsible_name = :resp';
                $params[':resp'] = substr(trim((string) $b['responsibleName']), 0, 140);
            }
            if (isset($b['whatsapp'])) {
                $fields[] = 'whatsapp = :wa';
                $params[':wa'] = substr(trim((string) $b['whatsapp']), 0, 40);
            }
            if (isset($b['email'])) {
                $fields[] = 'email = :email';
                $params[':email'] = substr(trim((string) $b['email']), 0, 160);
            }
            if (isset($b['instagram'])) {
                $fields[] = 'instagram = :ig';
                $params[':ig'] = substr(trim((string) $b['instagram']), 0, 120);
            }
            if (isset($b['cnpj'])) {
                $fields[] = 'cnpj = :cnpj';
                $params[':cnpj'] = substr(trim((string) $b['cnpj']), 0, 32);
            }
            if (isset($b['description'])) {
                $fields[] = 'description = :descr';
                $params[':descr'] = substr(trim((string) $b['description']), 0, 1500);
            }
            if (array_key_exists('logoUrl', $b)) {
                $fields[] = 'logo_url = :logo';
                $params[':logo'] = $sanitizeAwardImage($b['logoUrl'] !== null ? (string) $b['logoUrl'] : null);
            }
            if (isset($b['status']) && in_array((string) $b['status'], ['Pendente', 'Aprovada', 'Rejeitada'], true)) {
                $fields[] = 'status = :st';
                $params[':st'] = (string) $b['status'];
                if ($b['status'] === 'Aprovada') {
                    $fields[] = 'approved_at_label = :alabel';
                    $params[':alabel'] = date('d/m/Y · H:i');
                }
            }
            if ($fields !== []) {
                $upd = $pdo->prepare('UPDATE award_nominees SET ' . implode(', ', $fields) . ' WHERE id = :id');
                $upd->execute($params);
            }
            $stmt = $pdo->prepare('SELECT * FROM award_nominees WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $saved = $stmt->fetch();
            jsonResponse(200, ['ok' => true, 'item' => $saved ? $formatAwardNominee($saved, true) : null]);
        }

        if ($method === 'DELETE' && $itemId) {
            requireSuperAdmin($pdo, 'Apenas o Super Admin pode excluir empresas do Troféu Melhores do Ano.');
            $pdo->beginTransaction();
            try {
                $pdo->prepare('DELETE FROM award_votes WHERE nominee_id = :id')->execute([':id' => $itemId]);
                $pdo->prepare('DELETE FROM award_nominees WHERE id = :id')->execute([':id' => $itemId]);
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                jsonResponse(500, ['error' => 'Erro ao excluir empresa inscrita.']);
            }
            jsonResponse(200, ['ok' => true]);
        }
    }

    // Votação Anti-Duplicidade por WhatsApp + Dispositivo (/api/awards/vote/request-code & /api/awards/vote/confirm)
    if ($subResource === 'vote' && $method === 'POST') {
        $action = $itemId ?? '';
        $b = readJsonBody();

        if ($action === 'request-code') {
            if (trim((string) ($b['websiteHp'] ?? '')) !== '') {
                jsonResponse(400, ['error' => 'Solicitação bloqueada pela proteção anti-bot.']);
            }

            $cfgRow = $pdo->query("SELECT * FROM award_config WHERE id = 'default' LIMIT 1")->fetch();
            if ($cfgRow && !(bool) $cfgRow['voting_open']) {
                jsonResponse(403, ['error' => 'A votação desta edição está encerrada no momento.']);
            }

            $categoryId = trim(substr((string) ($b['categoryId'] ?? ''), 0, 64));
            $nomineeId = trim(substr((string) ($b['nomineeId'] ?? ''), 0, 64));
            $voterName = trim(substr((string) ($b['voterName'] ?? ''), 0, 140));
            $waInfo = $normalizeWa((string) ($b['whatsapp'] ?? ''));
            $email = trim(substr((string) ($b['email'] ?? ''), 0, 160));
            $city = trim(substr((string) ($b['city'] ?? ''), 0, 80));
            $deviceFp = trim(substr((string) ($b['deviceFingerprint'] ?? ''), 0, 140));

            if ($categoryId === '' || $nomineeId === '' || mb_strlen($voterName, 'UTF-8') < 3) {
                jsonResponse(400, ['error' => 'Informe seu nome completo e selecione a empresa para votar.']);
            }
            if (!$waInfo['valid']) {
                jsonResponse(400, ['error' => $waInfo['error']]);
            }
            if (strlen($deviceFp) < 8) {
                jsonResponse(400, ['error' => 'Não foi possível validar o identificador de segurança do dispositivo.']);
            }

            $requireEmail = $cfgRow && (bool) $cfgRow['require_email_verification'];
            if ($requireEmail && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                jsonResponse(400, ['error' => 'Informe um e-mail válido para concluir a validação dupla.']);
            }

            // Verifica se o candidato existe e está aprovado na categoria
            $nomStmt = $pdo->prepare("SELECT id, company_name, category_id, status FROM award_nominees WHERE id = :nid AND category_id = :cid LIMIT 1");
            $nomStmt->execute([':nid' => $nomineeId, ':cid' => $categoryId]);
            $nomRow = $nomStmt->fetch();
            if (!$nomRow || $nomRow['status'] !== 'Aprovada') {
                jsonResponse(404, ['error' => 'Empresa não encontrada ou ainda aguardando aprovação para votação.']);
            }

            $waHash = hash_hmac('sha256', $waInfo['digits'] . '|' . $categoryId, $awardsSecret);
            $devHash = hash_hmac('sha256', $deviceFp . '|' . $categoryId, $awardsSecret);
            $ipRaw = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
            $ipHash = hash('sha256', $ipRaw . '|fortmidia-awards-vote|' . $categoryId);

            // Trava 1: mesmo WhatsApp já votou nessa categoria
            $dupWa = $pdo->prepare('SELECT id FROM award_votes WHERE category_id = :cid AND whatsapp_hash = :wh LIMIT 1');
            $dupWa->execute([':cid' => $categoryId, ':wh' => $waHash]);
            if ($dupWa->fetch()) {
                jsonResponse(409, ['error' => 'Este número de WhatsApp já registrou voto nesta categoria. Só é permitido 1 voto por categoria.']);
            }

            // Trava 2: mesmo aparelho/navegador já votou nessa categoria
            $dupDev = $pdo->prepare('SELECT id FROM award_votes WHERE category_id = :cid AND device_hash = :dh LIMIT 1');
            $dupDev->execute([':cid' => $categoryId, ':dh' => $devHash]);
            if ($dupDev->fetch()) {
                jsonResponse(409, ['error' => 'Este aparelho/navegador já registrou voto nesta categoria.']);
            }

            // Trava 3: rate limit por IP na mesma categoria
            $ipStmt = $pdo->prepare('SELECT COUNT(*) FROM award_votes WHERE category_id = :cid AND ip_hash = :iph AND created_ts >= (NOW() - INTERVAL 1 HOUR)');
            $ipStmt->execute([':cid' => $categoryId, ':iph' => $ipHash]);
            if ((int) $ipStmt->fetchColumn() >= 6) {
                jsonResponse(429, ['error' => 'Limite de votos por hora atingido nesta rede. Tente novamente mais tarde.']);
            }

            // Limpa desafios antigos do mesmo WhatsApp
            $pdo->prepare('DELETE FROM award_otp_challenges WHERE expires_at < UTC_TIMESTAMP() OR (category_id = :cid AND whatsapp_hash = :wh)')
                ->execute([':cid' => $categoryId, ':wh' => $waHash]);

            $challengeId = 'otp-' . bin2hex(random_bytes(8));
            $code = (string) random_int(100000, 999999);
            $codeHash = hash('sha256', $code . '|' . $challengeId . '|' . $awardsSecret);
            $expiresAt = gmdate('Y-m-d H:i:s', time() + 600);

            $emailMasked = '';
            if ($email !== '' && str_contains($email, '@')) {
                [$localPart, $domainPart] = explode('@', $email, 2);
                $emailMasked = substr($localPart, 0, 2) . '***@' . $domainPart;
            }

            $insOtp = $pdo->prepare(
                'INSERT INTO award_otp_challenges (
                    id, category_id, nominee_id, voter_name, whatsapp_normalized, whatsapp_masked,
                    whatsapp_hash, email_masked, city, device_fingerprint, device_hash, ip_hash,
                    code_hash, attempts, used, expires_at
                ) VALUES (
                    :id, :cid, :nid, :vname, :wnorm, :wmask,
                    :wh, :emask, :city, :dfp, :dh, :iph,
                    :chash, 0, 0, :exp
                )'
            );
            $insOtp->execute([
                ':id' => $challengeId,
                ':cid' => $categoryId,
                ':nid' => $nomineeId,
                ':vname' => $voterName,
                ':wnorm' => $waInfo['digits'],
                ':wmask' => $waInfo['masked'],
                ':wh' => $waHash,
                ':emask' => $emailMasked,
                ':city' => $city,
                ':dfp' => $deviceFp,
                ':dh' => $devHash,
                ':iph' => $ipHash,
                ':chash' => $codeHash,
                ':exp' => $expiresAt,
            ]);

            $webhookUrl = trim((string) ($config['whatsapp_otp_webhook_url'] ?? ''));
            $deliveryMode = 'whatsapp_interactive';
            if ($webhookUrl !== '' && preg_match('#^https?://#i', $webhookUrl)) {
                $ch = curl_init($webhookUrl);
                curl_setopt_array($ch, [
                    CURLOPT_POST => true,
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_CONNECTTIMEOUT => 5,
                    CURLOPT_TIMEOUT => 8,
                    CURLOPT_HTTPHEADER => array_filter([
                        'Content-Type: application/json',
                        !empty($config['whatsapp_otp_token']) ? 'Authorization: Bearer ' . $config['whatsapp_otp_token'] : null,
                    ]),
                    CURLOPT_POSTFIELDS => json_encode([
                        'phone' => '55' . $waInfo['digits'],
                        'code' => $code,
                        'voterName' => $voterName,
                        'nomineeName' => $nomRow['company_name'],
                        'message' => "Troféu Melhores do Ano FortMídia/FortNews: seu código de validação de voto é {$code}. Válido por 10 minutos.",
                    ], JSON_UNESCAPED_UNICODE),
                ]);
                $wResp = curl_exec($ch);
                $wStatus = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
                curl_close($ch);
                if ($wResp !== false && $wStatus >= 200 && $wStatus < 300) {
                    $deliveryMode = 'whatsapp_webhook';
                }
            }

            $respPayload = [
                'ok' => true,
                'challengeId' => $challengeId,
                'whatsappMasked' => $waInfo['masked'],
                'expiresInSeconds' => 600,
                'deliveryMode' => $deliveryMode,
            ];
            if ($deliveryMode !== 'whatsapp_webhook') {
                // Em modo interativo (sem gateway pago acoplado), retorna o código único vinculado ao desafio + link wa.me
                $respPayload['verificationCode'] = $code;
            }
            jsonResponse(200, $respPayload);
        }

        if ($action === 'confirm') {
            $challengeId = trim(substr((string) ($b['challengeId'] ?? ''), 0, 64));
            $codeInput = preg_replace('/\D/', '', (string) ($b['code'] ?? '')) ?: '';

            if ($challengeId === '' || strlen($codeInput) !== 6) {
                jsonResponse(400, ['error' => 'Informe o código numérico de 6 dígitos recebido para validar o voto.']);
            }

            $otpStmt = $pdo->prepare('SELECT * FROM award_otp_challenges WHERE id = :id LIMIT 1');
            $otpStmt->execute([':id' => $challengeId]);
            $challenge = $otpStmt->fetch();
            if (!$challenge) {
                jsonResponse(404, ['error' => 'Desafio de verificação não encontrado. Solicite um novo código.']);
            }
            if ((int) $challenge['used'] === 1) {
                jsonResponse(409, ['error' => 'Este código já foi utilizado para registrar voto.']);
            }
            if (strtotime((string) $challenge['expires_at'] . ' UTC') < time()) {
                jsonResponse(410, ['error' => 'O código expirou após 10 minutos. Solicite um novo código.']);
            }
            if ((int) $challenge['attempts'] >= 5) {
                jsonResponse(429, ['error' => 'Número máximo de tentativas excedido. Solicite um novo código.']);
            }

            $expectedHash = hash('sha256', $codeInput . '|' . $challengeId . '|' . $awardsSecret);
            if (!hash_equals((string) $challenge['code_hash'], $expectedHash)) {
                $pdo->prepare('UPDATE award_otp_challenges SET attempts = attempts + 1 WHERE id = :id')
                    ->execute([':id' => $challengeId]);
                jsonResponse(400, ['error' => 'Código de verificação incorreto. Confira os 6 dígitos e tente novamente.']);
            }

            $voteId = 'vot-' . time() . '-' . bin2hex(random_bytes(3));
            $nowLabel = date('d/m/Y · H:i');
            $methodLabel = !empty($challenge['email_masked']) ? 'WhatsApp + E-mail' : 'WhatsApp + Código';

            $pdo->beginTransaction();
            try {
                $insVote = $pdo->prepare(
                    'INSERT INTO award_votes (
                        id, category_id, nominee_id, voter_name, whatsapp_normalized, whatsapp_masked,
                        whatsapp_hash, email_masked, city, device_fingerprint, device_hash, ip_hash,
                        verification_method, created_at_label
                    ) VALUES (
                        :id, :cid, :nid, :vname, :wnorm, :wmask,
                        :wh, :emask, :city, :dfp, :dh, :iph,
                        :vm, :clabel
                    )'
                );
                $insVote->execute([
                    ':id' => $voteId,
                    ':cid' => $challenge['category_id'],
                    ':nid' => $challenge['nominee_id'],
                    ':vname' => $challenge['voter_name'],
                    ':wnorm' => $challenge['whatsapp_normalized'],
                    ':wmask' => $challenge['whatsapp_masked'],
                    ':wh' => $challenge['whatsapp_hash'],
                    ':emask' => $challenge['email_masked'],
                    ':city' => $challenge['city'],
                    ':dfp' => $challenge['device_fingerprint'],
                    ':dh' => $challenge['device_hash'],
                    ':iph' => $challenge['ip_hash'],
                    ':vm' => $methodLabel,
                    ':clabel' => $nowLabel,
                ]);

                $pdo->prepare('UPDATE award_nominees SET votes_count = votes_count + 1 WHERE id = :nid')
                    ->execute([':nid' => $challenge['nominee_id']]);

                $pdo->prepare('UPDATE award_otp_challenges SET used = 1 WHERE id = :id')
                    ->execute([':id' => $challengeId]);

                $pdo->commit();
            } catch (PDOException $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                $sqlState = $e->getCode();
                if ($sqlState === '23000') {
                    jsonResponse(409, ['error' => 'Duplicidade bloqueada: este WhatsApp ou aparelho já votou nesta categoria.']);
                }
                jsonResponse(500, ['error' => 'Erro ao registrar voto auditado no MySQL.']);
            }

            $nomRows = $pdo->prepare("SELECT * FROM award_nominees WHERE status = 'Aprovada' ORDER BY votes_count DESC, company_name ASC");
            $nomRows->execute();
            jsonResponse(201, [
                'ok' => true,
                'voteId' => $voteId,
                'createdAt' => $nowLabel,
                'nominees' => array_map(fn($r) => $formatAwardNominee($r, false), $nomRows->fetchAll()),
            ]);
        }
    }

    // Revogação de voto fraudulento exclusiva do Super Admin (DELETE /api/awards/votes/{id})
    if ($subResource === 'votes' && $method === 'DELETE' && $itemId) {
        requireSuperAdmin($pdo, 'Apenas o Super Admin pode invalidar ou excluir um voto auditado.');
        $stmt = $pdo->prepare('SELECT id, nominee_id FROM award_votes WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $voteRow = $stmt->fetch();
        if (!$voteRow) {
            jsonResponse(404, ['error' => 'Registro de voto não encontrado.']);
        }
        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE FROM award_votes WHERE id = :id')->execute([':id' => $itemId]);
            $pdo->prepare('UPDATE award_nominees SET votes_count = GREATEST(0, votes_count - 1) WHERE id = :nid')
                ->execute([':nid' => $voteRow['nominee_id']]);
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            jsonResponse(500, ['error' => 'Erro ao remover registro de voto.']);
        }
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 12. CRM — Leads, Contratos & Pipeline de Clientes (/api/clientes/*)
// ----------------------------------------------------------------------------
if ($resource === 'clientes') {
    $pdo = getPdo($config);

    if ($subResource === 'leads') {
        // Exclusão em massa (Super Admin) — POST /api/clientes/leads/bulk-delete ou DELETE /api/clientes/leads
        if (($method === 'POST' && $itemId === 'bulk-delete') || ($method === 'DELETE' && $itemId === null)) {
            requireSuperAdmin($pdo, 'Apenas o Super Admin pode excluir leads em massa.');
            $b = readJsonBody();
            $deleteAll = !empty($b['all']) && $b['all'] === true;
            $rawIds = isset($b['ids']) && is_array($b['ids']) ? $b['ids'] : [];
            $cleanIds = array_values(array_unique(array_filter(
                array_map(static fn ($v): string => is_string($v) || is_int($v) ? trim((string) $v) : '', $rawIds),
                static fn (string $v): bool => $v !== '' && strlen($v) <= 120
            )));

            if (count($cleanIds) > 0) {
                $cleanIds = array_slice($cleanIds, 0, 500);
                $placeholders = implode(', ', array_fill(0, count($cleanIds), '?'));
                $stmt = $pdo->prepare("DELETE FROM crm_leads WHERE id IN ({$placeholders})");
                $stmt->execute($cleanIds);
                jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
            }

            if ($deleteAll) {
                $stmt = $pdo->prepare('DELETE FROM crm_leads');
                $stmt->execute();
                jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
            }

            jsonResponse(400, ['error' => 'Informe os IDs dos leads ou confirme a exclusão total (all: true).']);
        }

        // Envio público de lead pelo site FortMídia ou autenticado no painel
        if ($method === 'POST' && $itemId === null) {
            $b = readJsonBody();
            $row = buildLeadDbRow($b, true);
            insertFilteredRow($pdo, 'crm_leads', $row, false);
            $stmt = $pdo->prepare('SELECT * FROM crm_leads WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $row['id']]);
            $saved = $stmt->fetch();
            jsonResponse(201, ['item' => $saved ? formatLeadRow($saved) : array_merge($b, ['id' => $row['id']])]);
        }

        requireAuth($pdo);

        if ($method === 'GET') {
            $rows = $pdo->query('SELECT * FROM crm_leads ORDER BY created_at DESC LIMIT 300')->fetchAll();
            jsonResponse(200, ['items' => array_map('formatLeadRow', $rows)]);
        }

        if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
            $b = readJsonBody();
            $patch = buildLeadDbRow($b, false);
            updateFilteredRow($pdo, 'crm_leads', $itemId, $patch);
            $stmt = $pdo->prepare('SELECT * FROM crm_leads WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $saved = $stmt->fetch();
            jsonResponse(200, ['ok' => true, 'item' => $saved ? formatLeadRow($saved) : null]);
        }

        if ($method === 'DELETE' && $itemId) {
            $stmt = $pdo->prepare('DELETE FROM crm_leads WHERE id = :id');
            $stmt->execute([':id' => $itemId]);
            jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
        }
    }

    if ($subResource === 'contracts') {
        requireAuth($pdo);

        if ($method === 'GET') {
            $rows = $pdo->query('SELECT * FROM crm_contracts ORDER BY created_at DESC LIMIT 300')->fetchAll();
            jsonResponse(200, ['items' => array_map('formatContractRow', $rows)]);
        }

        // Exclusão em massa (Super Admin) — POST /api/clientes/contracts/bulk-delete ou DELETE /api/clientes/contracts
        if (($method === 'POST' && $itemId === 'bulk-delete') || ($method === 'DELETE' && $itemId === null)) {
            requireSuperAdmin($pdo, 'Apenas o Super Admin pode excluir contratos em massa.');
            $b = readJsonBody();
            $deleteAll = !empty($b['all']) && $b['all'] === true;
            $rawIds = isset($b['ids']) && is_array($b['ids']) ? $b['ids'] : [];
            $cleanIds = array_values(array_unique(array_filter(
                array_map(static fn ($v): string => is_string($v) || is_int($v) ? trim((string) $v) : '', $rawIds),
                static fn (string $v): bool => $v !== '' && strlen($v) <= 120
            )));

            if (count($cleanIds) > 0) {
                $cleanIds = array_slice($cleanIds, 0, 500);
                $placeholders = implode(', ', array_fill(0, count($cleanIds), '?'));
                $stmt = $pdo->prepare("DELETE FROM crm_contracts WHERE id IN ({$placeholders})");
                $stmt->execute($cleanIds);
                jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
            }

            if ($deleteAll) {
                $stmt = $pdo->prepare('DELETE FROM crm_contracts');
                $stmt->execute();
                jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
            }

            jsonResponse(400, ['error' => 'Informe os IDs dos contratos ou confirme a exclusão total (all: true).']);
        }

        if ($method === 'POST' && $itemId === null) {
            $b = readJsonBody();
            $row = buildContractDbRow($b, true);
            if ($row['client'] === '') {
                jsonResponse(400, ['error' => 'Informe o nome do cliente para salvar o contrato.']);
            }
            insertFilteredRow($pdo, 'crm_contracts', $row, false);
            $stmt = $pdo->prepare('SELECT * FROM crm_contracts WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $row['id']]);
            $saved = $stmt->fetch();
            jsonResponse(201, ['item' => $saved ? formatContractRow($saved) : array_merge($b, ['id' => $row['id']])]);
        }

        if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
            $b = readJsonBody();
            $patch = buildContractDbRow($b, false);
            updateFilteredRow($pdo, 'crm_contracts', $itemId, $patch);
            $stmt = $pdo->prepare('SELECT * FROM crm_contracts WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $saved = $stmt->fetch();
            jsonResponse(200, ['ok' => true, 'item' => $saved ? formatContractRow($saved) : null]);
        }

        if ($method === 'DELETE' && $itemId) {
            $stmt = $pdo->prepare('DELETE FROM crm_contracts WHERE id = :id');
            $stmt->execute([':id' => $itemId]);
            jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
        }
    }

    if ($subResource === 'tasks') {
        requireAuth($pdo);

        if ($method === 'GET') {
            $rows = $pdo->query('SELECT * FROM crm_client_tasks ORDER BY created_at DESC LIMIT 300')->fetchAll();
            jsonResponse(200, ['items' => array_map('formatTaskRow', $rows)]);
        }

        if (($method === 'POST' && $itemId === 'bulk-delete') || ($method === 'DELETE' && $itemId === null)) {
            requireSuperAdmin($pdo, 'Apenas o Super Admin pode excluir projetos do Pipeline.');
            $b = readJsonBody();
            $deleteAll = !empty($b['all']) && $b['all'] === true;
            $rawIds = isset($b['ids']) && is_array($b['ids']) ? $b['ids'] : [];
            $cleanIds = array_values(array_unique(array_filter(
                array_map(static fn ($v): string => is_string($v) || is_int($v) ? trim((string) $v) : '', $rawIds),
                static fn (string $v): bool => $v !== '' && strlen($v) <= 120
            )));

            if (count($cleanIds) > 0) {
                $cleanIds = array_slice($cleanIds, 0, 500);
                $placeholders = implode(', ', array_fill(0, count($cleanIds), '?'));
                $stmt = $pdo->prepare("DELETE FROM crm_client_tasks WHERE id IN ({$placeholders})");
                $stmt->execute($cleanIds);
                jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
            }

            if ($deleteAll) {
                $stmt = $pdo->prepare('DELETE FROM crm_client_tasks');
                $stmt->execute();
                jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
            }

            jsonResponse(400, ['error' => 'Informe os IDs dos projetos ou confirme a exclusão total (all: true).']);
        }

        if ($method === 'POST' && $itemId === null) {
            $b = readJsonBody();
            $row = buildTaskDbRow($b, true);
            insertFilteredRow($pdo, 'crm_client_tasks', $row, false);
            $stmt = $pdo->prepare('SELECT * FROM crm_client_tasks WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $row['id']]);
            $saved = $stmt->fetch();
            jsonResponse(201, ['item' => $saved ? formatTaskRow($saved) : array_merge($b, ['id' => $row['id']])]);
        }

        if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
            $b = readJsonBody();
            $patch = buildTaskDbRow($b, false);
            updateFilteredRow($pdo, 'crm_client_tasks', $itemId, $patch);
            $stmt = $pdo->prepare('SELECT * FROM crm_client_tasks WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $saved = $stmt->fetch();
            jsonResponse(200, ['ok' => true, 'item' => $saved ? formatTaskRow($saved) : null]);
        }

        if ($method === 'DELETE' && $itemId) {
            requireSuperAdmin($pdo, 'Apenas o Super Admin pode excluir projetos do Pipeline.');
            $stmt = $pdo->prepare('DELETE FROM crm_client_tasks WHERE id = :id');
            $stmt->execute([':id' => $itemId]);
            jsonResponse(200, ['ok' => true, 'deletedCount' => $stmt->rowCount()]);
        }
    }
}

// ----------------------------------------------------------------------------
// 13. Financeiro de Agência (/api/financeiro)
// ----------------------------------------------------------------------------
if ($resource === 'financeiro') {
    $pdo = getPdo($config);
    requireAuth($pdo);

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM financial_entries ORDER BY created_at DESC LIMIT 400')->fetchAll();
        jsonResponse(200, ['items' => array_map('formatFinancialRow', $rows)]);
    }

    if ($method === 'POST') {
        $b = readJsonBody();
        $row = buildFinancialDbRow($b, true);
        insertFilteredRow($pdo, 'financial_entries', $row, false);
        $stmt = $pdo->prepare('SELECT * FROM financial_entries WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $row['id']]);
        $saved = $stmt->fetch();
        jsonResponse(201, ['item' => $saved ? formatFinancialRow($saved) : array_merge($b, ['id' => $row['id']])]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        $b = readJsonBody();
        $patch = buildFinancialDbRow($b, false);
        updateFilteredRow($pdo, 'financial_entries', $itemId, $patch);
        $stmt = $pdo->prepare('SELECT * FROM financial_entries WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $saved = $stmt->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? formatFinancialRow($saved) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        $stmt = $pdo->prepare('DELETE FROM financial_entries WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 14. Campanhas de Publicidade (/api/campanhas)
// ----------------------------------------------------------------------------
if ($resource === 'campanhas') {
    $pdo = getPdo($config);
    requireAuth($pdo);

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 300')->fetchAll();
        jsonResponse(200, ['items' => array_map('formatCampaignRow', $rows)]);
    }

    if ($method === 'POST') {
        $b = readJsonBody();
        $row = buildCampaignDbRow($b, true);
        insertFilteredRow($pdo, 'campaigns', $row, false);
        $stmt = $pdo->prepare('SELECT * FROM campaigns WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $row['id']]);
        $saved = $stmt->fetch();
        jsonResponse(201, ['item' => $saved ? formatCampaignRow($saved) : array_merge($b, ['id' => $row['id']])]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        $b = readJsonBody();
        $patch = buildCampaignDbRow($b, false);
        updateFilteredRow($pdo, 'campaigns', $itemId, $patch);
        $stmt = $pdo->prepare('SELECT * FROM campaigns WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $saved = $stmt->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? formatCampaignRow($saved) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        $stmt = $pdo->prepare('DELETE FROM campaigns WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 15. Inventário OOH — Outdoors (/api/outdoors)
// ----------------------------------------------------------------------------
if ($resource === 'outdoors') {
    $pdo = getPdo($config);
    requireAuth($pdo);

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM outdoor_points ORDER BY code ASC LIMIT 300')->fetchAll();
        jsonResponse(200, ['items' => array_map('formatOutdoorRow', $rows)]);
    }

    if ($method === 'POST') {
        $b = readJsonBody();
        $row = buildOutdoorDbRow($b, true);
        insertFilteredRow($pdo, 'outdoor_points', $row, false);
        $stmt = $pdo->prepare('SELECT * FROM outdoor_points WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $row['id']]);
        $saved = $stmt->fetch();
        jsonResponse(201, ['item' => $saved ? formatOutdoorRow($saved) : array_merge($b, ['id' => $row['id']])]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        $b = readJsonBody();
        $existsStmt = $pdo->prepare('SELECT id FROM outdoor_points WHERE id = :id LIMIT 1');
        $existsStmt->execute([':id' => $itemId]);
        $exists = (bool) $existsStmt->fetch();

        if ($exists) {
            $patch = buildOutdoorDbRow($b, false);
            updateFilteredRow($pdo, 'outdoor_points', $itemId, $patch);
        } else {
            $row = buildOutdoorDbRow(array_merge($b, ['id' => $itemId]), true);
            insertFilteredRow($pdo, 'outdoor_points', $row, false);
        }

        $stmt = $pdo->prepare('SELECT * FROM outdoor_points WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $saved = $stmt->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? formatOutdoorRow($saved) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        $stmt = $pdo->prepare('DELETE FROM outdoor_points WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 16. Usuários (/api/usuarios) — Gestão protegida (senhas exclusivas Super Admin)
// ----------------------------------------------------------------------------
if ($resource === 'usuarios') {
    $pdo = getPdo($config);
    $currentAdmin = requireAdmin($pdo);
    $userCols = ensureUsersLoginNameColumn($pdo);
    $selectUserCols = 'id, name, ' . (isset($userCols['login_name']) ? 'login_name, ' : '') .
        'role, hierarchy_level, department, email, phone, avatar_url, bio, linked_client_name, allowed_modules_json, permissions_json, active';

    if ($method === 'GET') {
        $rows = $pdo->query(
            "SELECT {$selectUserCols} FROM users ORDER BY hierarchy_level ASC, name ASC"
        )->fetchAll();
        jsonResponse(200, ['items' => array_map('formatUserRow', $rows)]);
    }

    if ($method === 'POST') {
        // Apenas Super Admin pode cadastrar usuários e criar senhas de acesso
        requireSuperAdmin($pdo);

        $b = readJsonBody();
        $name = trim((string) ($b['name'] ?? ''));
        $rawLogin = trim((string) ($b['loginName'] ?? ''));
        $email = strtolower(trim((string) ($b['email'] ?? '')));
        $password = (string) ($b['password'] ?? '');

        if ($name === '') {
            jsonResponse(400, ['error' => 'Informe o nome do usuário.']);
        }

        $loginSlug = $rawLogin !== ''
            ? slugifyLoginName($rawLogin)
            : ($email !== '' && str_contains($email, '@')
                ? slugifyLoginName(explode('@', $email)[0])
                : slugifyLoginName(explode(' ', $name)[0]));

        if ($email === '' && $loginSlug !== '') {
            $email = $loginSlug . '@fortmidia.local';
        }

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            jsonResponse(400, ['error' => 'Informe um nome de login simples ou e-mail válido.']);
        }
        if (strlen($password) < 6) {
            jsonResponse(400, ['error' => 'A senha de acesso deve ter pelo menos 6 caracteres.']);
        }

        $id = trim((string) ($b['id'] ?? ('usr-' . time())));
        $userDbRow = [
            'id' => $id,
            'name' => $name,
            'login_name' => $loginSlug !== '' ? $loginSlug : null,
            'role' => trim((string) ($b['role'] ?? 'Executivo Comercial')),
            'hierarchy_level' => (int) ($b['hierarchyLevel'] ?? 4),
            'department' => trim((string) ($b['department'] ?? 'Operações FortMídia')),
            'email' => $email,
            'phone' => trim((string) ($b['phone'] ?? '')),
            'password_hash' => password_hash($password, PASSWORD_BCRYPT),
            'avatar_url' => (string) ($b['avatarUrl'] ?? ''),
            'bio' => (string) ($b['bio'] ?? ''),
            'linked_client_name' => !empty($b['linkedClientName']) ? (string) $b['linkedClientName'] : null,
            'allowed_modules_json' => json_encode($b['allowedModules'] ?? [], JSON_UNESCAPED_UNICODE),
            'permissions_json' => json_encode($b['permissions'] ?? [], JSON_UNESCAPED_UNICODE),
            'active' => !isset($b['active']) || $b['active'] ? 1 : 0,
        ];

        try {
            insertFilteredRow($pdo, 'users', $userDbRow, false);
        } catch (PDOException $e) {
            if ((string) $e->getCode() === '23000') {
                jsonResponse(409, ['error' => 'Já existe um usuário cadastrado com este nome de login ou e-mail.']);
            }
            jsonResponse(500, ['error' => 'Erro ao cadastrar usuário no MySQL.']);
        }

        $sel = $pdo->prepare("SELECT {$selectUserCols} FROM users WHERE id = :id LIMIT 1");
        $sel->execute([':id' => $id]);
        $saved = $sel->fetch();
        jsonResponse(201, ['ok' => true, 'id' => $id, 'item' => $saved ? formatUserRow($saved) : null]);
    }

    if (($method === 'PUT' || $method === 'PATCH') && $itemId) {
        $b = readJsonBody();
        $actorIsSuperAdmin = ((int) ($currentAdmin['hierarchyLevel'] ?? 99)) === 1;

        $checkStmt = $pdo->prepare('SELECT id, hierarchy_level, email FROM users WHERE id = :id LIMIT 1');
        $checkStmt->execute([':id' => $itemId]);
        $existingUser = $checkStmt->fetch();

        // Se o registro ainda não existir fisicamente na tabela `users`, força gravação via INSERT (somente Super Admin)
        if (!$existingUser) {
            if (!$actorIsSuperAdmin) {
                jsonResponse(403, ['error' => 'Apenas o Super Admin pode gravar novas credenciais na tabela users.']);
            }
            $name = trim((string) ($b['name'] ?? ''));
            $rawLogin = trim((string) ($b['loginName'] ?? ''));
            $email = strtolower(trim((string) ($b['email'] ?? '')));
            $password = trim((string) ($b['password'] ?? ''));

            if ($name === '') {
                jsonResponse(400, ['error' => 'Informe o nome do usuário para gravar na tabela users.']);
            }
            if (strlen($password) < 6) {
                jsonResponse(400, [
                    'error' => 'Este usuário ainda não está gravado na tabela users do MySQL. Defina uma senha (mín. 6 caracteres) para salvar as credenciais.',
                ]);
            }

            $loginSlug = $rawLogin !== ''
                ? slugifyLoginName($rawLogin)
                : ($email !== '' && str_contains($email, '@')
                    ? slugifyLoginName(explode('@', $email)[0])
                    : slugifyLoginName(explode(' ', $name)[0]));
            if ($email === '' && $loginSlug !== '') {
                $email = $loginSlug . '@fortmidia.local';
            }
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                jsonResponse(400, ['error' => 'Informe um nome de login simples ou e-mail válido.']);
            }

            $userDbRow = [
                'id' => $itemId,
                'name' => $name,
                'login_name' => $loginSlug !== '' ? $loginSlug : null,
                'role' => trim((string) ($b['role'] ?? 'Executivo Comercial')),
                'hierarchy_level' => (int) ($b['hierarchyLevel'] ?? 4),
                'department' => trim((string) ($b['department'] ?? 'Operações FortMídia')),
                'email' => $email,
                'phone' => trim((string) ($b['phone'] ?? '')),
                'password_hash' => password_hash($password, PASSWORD_BCRYPT),
                'avatar_url' => (string) ($b['avatarUrl'] ?? ''),
                'bio' => (string) ($b['bio'] ?? ''),
                'linked_client_name' => !empty($b['linkedClientName']) ? (string) $b['linkedClientName'] : null,
                'allowed_modules_json' => json_encode($b['allowedModules'] ?? [], JSON_UNESCAPED_UNICODE),
                'permissions_json' => json_encode($b['permissions'] ?? [], JSON_UNESCAPED_UNICODE),
                'active' => !isset($b['active']) || $b['active'] ? 1 : 0,
            ];

            try {
                insertFilteredRow($pdo, 'users', $userDbRow, false);
            } catch (PDOException $e) {
                if ((string) $e->getCode() === '23000') {
                    jsonResponse(409, ['error' => 'Já existe um usuário com este nome de login ou e-mail na tabela users.']);
                }
                jsonResponse(500, ['error' => 'Erro ao gravar credenciais na tabela users do MySQL.']);
            }

            $sel = $pdo->prepare("SELECT {$selectUserCols} FROM users WHERE id = :id LIMIT 1");
            $sel->execute([':id' => $itemId]);
            $saved = $sel->fetch();
            jsonResponse(200, ['ok' => true, 'created' => true, 'item' => $saved ? formatUserRow($saved) : null]);
        }

        // Protege conta Super Admin e impede alteração de senha/hierarquia/permissões por não-Super-Admin
        if (!$actorIsSuperAdmin && ((int) ($existingUser['hierarchy_level'] ?? 99)) === 1) {
            jsonResponse(403, ['error' => 'Apenas o Super Admin pode alterar contas de Super Admin.']);
        }

        if (array_key_exists('password', $b) && trim((string) $b['password']) !== '' && !$actorIsSuperAdmin) {
            jsonResponse(403, ['error' => 'Apenas o Super Admin pode definir ou alterar senhas de acesso.']);
        }

        $patch = [];
        if (array_key_exists('name', $b)) $patch['name'] = trim((string) $b['name']);
        if (array_key_exists('department', $b)) $patch['department'] = trim((string) $b['department']);
        if (array_key_exists('phone', $b)) $patch['phone'] = trim((string) $b['phone']);
        if (array_key_exists('avatarUrl', $b)) $patch['avatar_url'] = (string) $b['avatarUrl'];
        if (array_key_exists('bio', $b)) $patch['bio'] = (string) $b['bio'];
        if (array_key_exists('linkedClientName', $b)) {
            $patch['linked_client_name'] = !empty($b['linkedClientName']) ? (string) $b['linkedClientName'] : null;
        }

        // Campos de credenciais e hierarquia exclusivos do Super Admin
        if ($actorIsSuperAdmin) {
            if (array_key_exists('loginName', $b)) {
                $slug = slugifyLoginName((string) $b['loginName']);
                $patch['login_name'] = $slug !== '' ? $slug : null;
            }
            if (array_key_exists('role', $b)) $patch['role'] = trim((string) $b['role']);
            if (array_key_exists('hierarchyLevel', $b)) $patch['hierarchy_level'] = (int) $b['hierarchyLevel'];
            if (array_key_exists('email', $b)) {
                $email = strtolower(trim((string) $b['email']));
                if ($email === '' && !empty($patch['login_name'])) {
                    $email = $patch['login_name'] . '@fortmidia.local';
                }
                if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                    jsonResponse(400, ['error' => 'E-mail informado é inválido.']);
                }
                if ($email !== '') {
                    $patch['email'] = $email;
                }
            }
            if (array_key_exists('allowedModules', $b)) {
                $patch['allowed_modules_json'] = json_encode($b['allowedModules'] ?? [], JSON_UNESCAPED_UNICODE);
            }
            if (array_key_exists('permissions', $b)) {
                $patch['permissions_json'] = json_encode($b['permissions'] ?? [], JSON_UNESCAPED_UNICODE);
            }
            if (array_key_exists('active', $b)) {
                $patch['active'] = $b['active'] ? 1 : 0;
            }
            if (array_key_exists('password', $b) && trim((string) $b['password']) !== '') {
                $newPassword = (string) $b['password'];
                if (strlen($newPassword) < 6) {
                    jsonResponse(400, ['error' => 'A nova senha deve ter pelo menos 6 caracteres.']);
                }
                $patch['password_hash'] = password_hash($newPassword, PASSWORD_BCRYPT);
            }
        }

        try {
            updateFilteredRow($pdo, 'users', $itemId, $patch);
        } catch (PDOException $e) {
            if ((string) $e->getCode() === '23000') {
                jsonResponse(409, ['error' => 'Este nome de login ou e-mail já está em uso por outro usuário.']);
            }
            jsonResponse(500, ['error' => 'Erro ao atualizar usuário no MySQL.']);
        }

        $sel = $pdo->prepare("SELECT {$selectUserCols} FROM users WHERE id = :id LIMIT 1");
        $sel->execute([':id' => $itemId]);
        $saved = $sel->fetch();
        jsonResponse(200, ['ok' => true, 'item' => $saved ? formatUserRow($saved) : null]);
    }

    if ($method === 'DELETE' && $itemId) {
        requireSuperAdmin($pdo);
        if ($itemId === $currentAdmin['id']) {
            jsonResponse(400, ['error' => 'Não é permitido excluir o próprio usuário atualmente conectado.']);
        }
        $stmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
        $stmt->execute([':id' => $itemId]);
        jsonResponse(200, ['ok' => true]);
    }
}

// ----------------------------------------------------------------------------
// 17. Proxy Seguro de IA (/api/ai) — GEMINI_API_KEY lida APENAS no servidor
// ----------------------------------------------------------------------------
if ($resource === 'ai' && $method === 'POST') {
    $pdo = getPdo($config);
    requireAuth($pdo);

    $rawApiKey = (string) ($config['gemini_api_key'] ?? '');
    if (trim($rawApiKey) === '') {
        $rawApiKey = (string) (getenv('GEMINI_API_KEY') ?: ($_ENV['GEMINI_API_KEY'] ?? ($_SERVER['GEMINI_API_KEY'] ?? '')));
    }
    $apiKey = trim($rawApiKey, " \t\n\r\0\x0B\"'");

    $body = readJsonBody();
    $action = strtolower(trim((string) ($body['action'] ?? '')));

    if (!in_array($action, ['scan-news', 'generate-ticker', 'generate-thumbnail', 'generate-social-caption', 'transcribe-audio'], true)) {
        jsonResponse(400, [
            'error' => 'Ação IA inválida. Utilize: scan-news, generate-ticker, generate-thumbnail, generate-social-caption ou transcribe-audio.',
        ]);
    }

    $stripEmojisPhp = static function (string $text): string {
        $cleaned = preg_replace(
            '/[\x{1F000}-\x{1FAFF}\x{2600}-\x{27BF}\x{2300}-\x{23FF}\x{FE0E}\x{FE0F}\x{200D}\x{20E3}]/u',
            '',
            $text
        );
        $cleaned = str_replace("\r\n", "\n", (string) ($cleaned ?? $text));
        $lines = array_map(
            static fn(string $line): string => trim((string) preg_replace('/[ \t]{2,}/', ' ', $line)),
            explode("\n", $cleaned)
        );
        return trim((string) preg_replace('/\n{3,}/', "\n\n", implode("\n", $lines)));
    };

    $sanitizeErr = static function (string $msg) use ($apiKey): string {
        if ($apiKey !== '') {
            $msg = str_replace($apiKey, '[REDACTED]', $msg);
        }
        return trim($msg);
    };

    $isPublicHttpUrl = static function (string $url): bool {
        $parts = parse_url($url);
        if (!is_array($parts)) {
            return false;
        }
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        if (!in_array($scheme, ['http', 'https'], true) || $host === '') {
            return false;
        }
        if (in_array($host, ['localhost', '127.0.0.1', '::1', '0.0.0.0'], true) || str_ends_with($host, '.local')) {
            return false;
        }
        $ip = filter_var($host, FILTER_VALIDATE_IP) ? $host : gethostbyname($host);
        if (filter_var($ip, FILTER_VALIDATE_IP)) {
            if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return false;
            }
        }
        return true;
    };

    $fetchPublicUrl = static function (string $url, int $timeout = 12) use ($isPublicHttpUrl): array {
        if (!$isPublicHttpUrl($url)) {
            return ['ok' => false, 'body' => '', 'httpCode' => 0];
        }
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 4,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; FortNewsBot/1.0; +https://fortnews.com.br)',
            CURLOPT_HTTPHEADER => [
                'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language: pt-BR,pt;q=0.9,en;q=0.7',
            ],
        ]);
        $resp = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp === false || $code < 200 || $code >= 400) {
            return ['ok' => false, 'body' => '', 'httpCode' => $code];
        }
        return ['ok' => true, 'body' => (string) $resp, 'httpCode' => $code];
    };

    $normalizeFingerprint = static function (string $text): string {
        $lower = mb_strtolower($text, 'UTF-8');
        $ascii = strtr($lower, [
            'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a',
            'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
            'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i',
            'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o',
            'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u',
            'ç' => 'c', 'ñ' => 'n',
        ]);
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', $ascii));
    };

    $cleanEditorialTitle = static function (string $rawTitle, string $sourceName = '', string $host = '') use ($stripEmojisPhp): string {
        $t = $stripEmojisPhp(html_entity_decode(strip_tags($rawTitle), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $t = trim((string) preg_replace('/\s+/u', ' ', $t));
        if ($t === '') {
            return '';
        }

        // Remove explicit source/portal name suffix (with or without separator)
        $candidatesToStrip = [];
        if ($sourceName !== '') {
            $candidatesToStrip[] = $sourceName;
        }
        if ($host !== '') {
            $bareHost = (string) preg_replace('/^www\./i', '', $host);
            $candidatesToStrip[] = $bareHost;
            $hostRoot = explode('.', $bareHost)[0] ?? '';
            if (strlen($hostRoot) >= 4) {
                $candidatesToStrip[] = $hostRoot;
            }
        }
        foreach ($candidatesToStrip as $portal) {
            $quoted = preg_quote(trim($portal), '/');
            if ($quoted === '') {
                continue;
            }
            $t = (string) preg_replace('/(?:\s*[-–—|•:\/»]+\s*|\s+)' . $quoted . '\s*$/iu', '', $t);
        }

        // Strip generic trailing portal brand after separator (" - Conexão Juquery", " | G1", " — Folha", etc.)
        if (preg_match('/^(.{22,}?)\s+(?:[-–—|•»]+)\s+([^\-–—|•»]{2,45})$/u', $t, $m)) {
            $left = trim($m[1]);
            $right = trim($m[2]);
            $rightWords = preg_split('/\s+/u', $right) ?: [];
            if (count($rightWords) <= 5 && !preg_match('/[!?]$/u', $right)) {
                $t = $left;
            }
        }

        $t = trim($t, " \t\n\r\0\x0B-|•–—:");
        if (mb_strlen($t, 'UTF-8') > 120) {
            $cut = mb_substr($t, 0, 117, 'UTF-8');
            $lastSpace = mb_strrpos($cut, ' ', 0, 'UTF-8');
            $t = ($lastSpace !== false && $lastSpace > 60 ? mb_substr($cut, 0, $lastSpace, 'UTF-8') : $cut) . '...';
        }
        return trim($t);
    };

    $inferEditorialSealPhp = static function (string $text): string {
        $lower = mb_strtolower($text, 'UTF-8');
        if (preg_match('/(urgente|alerta|emerg[eê]ncia|acidente|interditad|inc[eê]ndio|desabamento|enchente)/u', $lower)) {
            return 'Urgente';
        }
        if (preg_match('/(pol[ií]cia|seguran[cç]a|roubo|furto|delegacia|gcm|guarda civil|homic[ií]dio|crime|opera[cç][aã]o policial|preso|pris[aã]o)/u', $lower)) {
            return 'Segurança';
        }
        if (preg_match('/(sa[uú]de|hospital|ubs|vacina|vacina[cç][aã]o|sus|m[eé]dico|upa|dengue|enfermeir|atendimento m[eé]dico)/u', $lower)) {
            return 'Saúde';
        }
        if (preg_match('/(educa[cç][aã]o|escola|creche|fatec|etec|universidade|faculdade|enem|aluno|professor|matr[ií]cula|vestibular)/u', $lower)) {
            return 'Educação';
        }
        if (preg_match('/(igreja|missa|culto|religi[aã]o|par[oó]quia|pastor|padre|evang[eé]lic|cat[oó]lic|prociss[aã]o)/u', $lower)) {
            return 'Religião';
        }
        if (preg_match('/(curiosidade|descoberta|mist[eé]rio|recorde|voc[eê] sabia|in[eé]dito|hist[oó]ria curiosa)/u', $lower)) {
            return 'Curiosidades';
        }
        if (preg_match('/(feira do rolo|troca|rolo|classificados|desapego|usados)/u', $lower)) {
            return 'Feira do Rolo';
        }
        if (preg_match('/(emprego|vaga|vagas|contrata[cç][aã]o|processo seletivo|pat|curr[ií]culo|est[aá]gio|clt)/u', $lower)) {
            return 'Emprego';
        }
        if (preg_match('/(oportunidade|oportunidades|concurso|bolsa de estudo|curso gratuito|edital|inscri[cç][oõ]es abertas|im[oó]vel|im[oó]veis)/u', $lower)) {
            return 'Oportunidades';
        }
        if (preg_match('/(neg[oó]cio|startup|franquia|empreendedor|com[eé]rcio local|lojista|parceria empresarial)/u', $lower)) {
            return 'Negócios';
        }
        if (preg_match('/(economia|investimento|ind[uú]stria|f[aá]brica|fabricar[aá]|agroneg[oó]cio|fungicida|imposto|pib|d[oó]lar|infla[cç][aã]o|mercado|empresa|exporta[cç][aã]o|produ[cç][aã]o)/u', $lower)) {
            return 'Economia';
        }
        if (preg_match('/(futebol|esporte|campeonato|copa|atleta|corrida|torneio|est[aá]dio|basquete|v[oô]lei)/u', $lower)) {
            return 'Esporte';
        }
        if (preg_match('/(chuva|tempo|clima|previs[aã]o|temperatura|frente fria|defesa civil|temporal|calor)/u', $lower)) {
            return 'Tempo';
        }
        if (preg_match('/(show|festival|cultura|teatro|cinema|anivers[aá]rio da cidade|turn[eê]|m[uú]sica|atra[cç][aã]o)/u', $lower)) {
            return 'Entretenimento';
        }
        if (preg_match('/(parque|lazer|turismo|passeio|feira livre|gastronomia|feriado)/u', $lower)) {
            return 'Lazer';
        }
        if (preg_match('/(c[aâ]mara|vereador|prefeito|deputado|elei[cç][aã]o|elei[cç][oõ]es|partido|senado|congresso|pol[ií]tica|governador|projeto de lei|sess[aã]o ordin[aá]ria)/u', $lower)) {
            return 'Política';
        }
        if (preg_match('/(acidente|colis[aã]o|atropelamento|capotamento|engavetamento|batida)/u', $lower)) {
            return 'Acidente';
        }
        if (preg_match('/(cat[aá]strofe|desabamento|deslizamento|enchente|alagamento|calamidade|inc[eê]ndio florestal|trag[eé]dia)/u', $lower)) {
            return 'Catástrofe';
        }
        if (preg_match('/(den[uú]ncia|irregularidade|fraude|golpe|desvio|reclama[cç][aã]o)/u', $lower)) {
            return 'Denúncia';
        }
        if (preg_match('/(cptm|linha 7|trem|trens|esta[cç][aã]o|ferrovi[aá]ri|rodovia|tr[aâ]nsito|[oô]nibus|mobilidade|transporte|ped[aá]gio)/u', $lower)) {
            return 'Transporte';
        }
        if (preg_match('/(viagem|viagens|turismo|aeroporto|passagem|hotel|roteiro|destino)/u', $lower)) {
            return 'Viagens';
        }
        if (preg_match('/(desaparecid[oa]|sumid[oa]|procura-se|desaparecimento)/u', $lower)) {
            return 'Desaparecido';
        }
        if (preg_match('/(utilidade p[uú]blica|vacina[cç][aã]o|campanha de doa[cç][aã]o|aviso [àa] popula[cç][aã]o|falta de [aá]gua|falta de energia|corte de [aá]gua)/u', $lower)) {
            return 'Utilidade Pública';
        }
        if (preg_match('/(servi[cç]o|servi[cç]os|poupatempo|atendimento|documentos|consumidor|agendamento)/u', $lower)) {
            return 'Serviços';
        }
        if (preg_match('/(lazer|passeio|parque|show|festival|fim de semana|programa[cç][aã]o)/u', $lower)) {
            return 'Lazer';
        }
        if (preg_match('/(prefeitura|obra|asfalto|bairro|munic[ií]pio|cidade|pavimenta[cç][aã]o)/u', $lower)) {
            return 'Cidades';
        }
        if (preg_match('/(cotidiano|dia a dia|comunidade|morador)/u', $lower)) {
            return 'Cotidiano';
        }
        return 'Cidades';
    };

    $inferCityPhp = static function (string $text, string $fallbackRegion): string {
        $lower = mb_strtolower($text, 'UTF-8');
        $cityMap = [
            'Franco da Rocha' => ['franco da rocha', 'juquery'],
            'Caieiras' => ['caieiras'],
            'Francisco Morato' => ['francisco morato', 'morato'],
            'Cajamar' => ['cajamar', 'jordanésia', 'jordanesia', 'polvilho'],
            'Mairiporã' => ['mairiporã', 'mairipora', 'terra preta'],
            'Jundiaí' => ['jundiaí', 'jundiai'],
            'Campo Limpo' => ['campo limpo paulista', 'campo limpo'],
            'Várzea Paulista' => ['várzea paulista', 'varzea paulista'],
            'Atibaia' => ['atibaia'],
            'Campinas' => ['campinas'],
            'Regional CIMBAJU' => ['cimbaju', 'bacia do juquery'],
            'Capital' => ['na capital paulista', 'capital paulista', 'centro de são paulo'],
            'São Paulo (Capital & RMSP)' => ['são paulo', 'sao paulo', 'estado de sp', 'em sp', 'rmsp', 'grande sp', 'grande são paulo'],
            'Brasil' => ['brasília', 'brasilia', 'governo federal', 'no brasil', 'em todo o país'],
        ];
        foreach ($cityMap as $canonical => $needles) {
            foreach ($needles as $needle) {
                if (str_contains($lower, $needle)) {
                    return $canonical;
                }
            }
        }
        return $fallbackRegion;
    };

    $buildSocialHashtagsPhp = static function (string $city, string $seal): string {
        $slugify = static function (string $val): string {
            $s = strtr(mb_strtolower($val, 'UTF-8'), [
                'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a',
                'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
                'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i',
                'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o',
                'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u',
                'ç' => 'c', 'ñ' => 'n',
            ]);
            $parts = preg_split('/[^a-z0-9]+/', $s) ?: [];
            $camel = '';
            foreach ($parts as $p) {
                if ($p !== '') {
                    $camel .= ucfirst($p);
                }
            }
            return $camel;
        };
        $tags = ['#JornalFortNews', '#GrupoFortMidia'];
        $cityTag = $slugify($city);
        if ($cityTag !== '' && strlen($cityTag) <= 24) {
            $tags[] = '#' . $cityTag;
        }
        if (in_array($city, ['Franco da Rocha', 'Caieiras', 'Francisco Morato', 'Cajamar', 'Mairiporã', 'Regional CIMBAJU'], true)) {
            $tags[] = '#CIMBAJU';
        }
        $sealTag = $slugify($seal);
        if ($sealTag !== '' && !in_array('#' . $sealTag, $tags, true)) {
            $tags[] = '#' . $sealTag;
        }
        $tags[] = '#Noticias';
        return implode(' ', array_values(array_unique($tags)));
    };

    $extractHtmlArticle = static function (string $html, string $url) use ($cleanEditorialTitle, $stripEmojisPhp): ?array {
        $host = (string) (parse_url($url, PHP_URL_HOST) ?: 'Portal de Referência');
        $siteName = '';
        if (preg_match('/<meta[^>]+property=["\']og:site_name["\'][^>]+content=["\']([^"\']+)["\']/i', $html, $m)
            || preg_match('/<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:site_name["\']/i', $html, $m)) {
            $siteName = trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        }

        // Try JSON-LD NewsArticle / Article first for structured editorial fields
        $ldTitle = '';
        $ldDesc = '';
        $ldBody = '';
        $ldImage = '';
        $ldDate = '';
        if (preg_match_all('/<script[^>]+type=["\']application\/ld\+json["\'][^>]*>(.*?)<\/script>/is', $html, $ldMatches)) {
            foreach ($ldMatches[1] as $rawLd) {
                $ldData = json_decode(trim($rawLd), true);
                if (!is_array($ldData)) {
                    continue;
                }
                $nodes = isset($ldData['@graph']) && is_array($ldData['@graph']) ? $ldData['@graph'] : [$ldData];
                foreach ($nodes as $node) {
                    if (!is_array($node)) {
                        continue;
                    }
                    $types = $node['@type'] ?? '';
                    $typeStr = is_array($types) ? implode(' ', $types) : (string) $types;
                    if (!preg_match('/(NewsArticle|Article|ReportageNewsArticle|BlogPosting)/i', $typeStr)) {
                        continue;
                    }
                    if ($ldTitle === '' && is_string($node['headline'] ?? null)) {
                        $ldTitle = trim($node['headline']);
                    }
                    if ($ldDesc === '' && is_string($node['description'] ?? null)) {
                        $ldDesc = trim($node['description']);
                    }
                    if ($ldBody === '' && is_string($node['articleBody'] ?? null)) {
                        $ldBody = trim($node['articleBody']);
                    }
                    if ($ldDate === '' && is_string($node['datePublished'] ?? null)) {
                        $ldDate = trim($node['datePublished']);
                    }
                    if ($ldImage === '' && isset($node['image'])) {
                        if (is_string($node['image']) && preg_match('/^https?:\/\//i', $node['image'])) {
                            $ldImage = $node['image'];
                        } elseif (is_array($node['image'])) {
                            $cand = $node['image']['url'] ?? ($node['image'][0]['url'] ?? ($node['image'][0] ?? ''));
                            if (is_string($cand) && preg_match('/^https?:\/\//i', $cand)) {
                                $ldImage = $cand;
                            }
                        }
                    }
                }
            }
        }

        $rawTitle = $ldTitle;
        if ($rawTitle === '') {
            if (preg_match('/<h1[^>]*>(.*?)<\/h1>/is', $html, $m)) {
                $h1Text = trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
                if (mb_strlen($h1Text, 'UTF-8') >= 18) {
                    $rawTitle = $h1Text;
                }
            }
        }
        if ($rawTitle === '') {
            if (preg_match('/<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']/i', $html, $m)
                || preg_match('/<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:title["\']/i', $html, $m)
                || preg_match('/<title[^>]*>(.*?)<\/title>/is', $html, $m)) {
                $rawTitle = trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            }
        }
        $title = $cleanEditorialTitle($rawTitle, $siteName, $host);

        $description = $ldDesc;
        if ($description === '') {
            if (preg_match('/<meta[^>]+(?:property|name)=["\'](?:og:description|description)["\'][^>]+content=["\']([^"\']+)["\']/i', $html, $m)
                || preg_match('/<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:description|description)["\']/i', $html, $m)) {
                $description = trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            }
        }
        $description = $stripEmojisPhp((string) preg_replace('/\s+/u', ' ', $description));

        $imageUrl = $ldImage;
        if ($imageUrl === '') {
            if (preg_match('/<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']/i', $html, $m)
                || preg_match('/<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']/i', $html, $m)) {
                $candImg = trim(html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
                if (preg_match('/^https?:\/\//i', $candImg)) {
                    $imageUrl = $candImg;
                }
            }
        }

        if ($ldDate === '') {
            if (preg_match('/<meta[^>]+property=["\']article:published_time["\'][^>]+content=["\']([^"\']+)["\']/i', $html, $m)) {
                $ldDate = trim($m[1]);
            }
        }

        $noisePattern = '/^(leia tamb[eé]m|veja tamb[eé]m|compartilhe|siga nossas|receba as not[ií]cias|todos os direitos|copyright|publicidade|clique aqui|assine|utilizamos cookies|pol[ií]tica de privacidade|participe do nosso grupo|entre no grupo|foto:|cr[eé]dito:|por redaç[aã]o\s*$)/iu';

        $paragraphs = [];
        if ($ldBody !== '') {
            $ldChunks = preg_split('/\r?\n+/', $stripEmojisPhp(html_entity_decode(strip_tags($ldBody), ENT_QUOTES | ENT_HTML5, 'UTF-8'))) ?: [];
            foreach ($ldChunks as $chunk) {
                $cleanP = trim((string) preg_replace('/\s+/u', ' ', $chunk));
                if (mb_strlen($cleanP, 'UTF-8') >= 50 && !preg_match($noisePattern, $cleanP)) {
                    $paragraphs[] = $cleanP;
                }
                if (count($paragraphs) >= 6) {
                    break;
                }
            }
        }

        if (count($paragraphs) < 2) {
            $noScripts = (string) preg_replace('/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe)[^>]*>.*?<\/\1>/is', ' ', $html);
            $scopeHtml = $noScripts;
            if (preg_match('/<article[^>]*>(.*?)<\/article>/is', $noScripts, $am) && mb_strlen(strip_tags($am[1]), 'UTF-8') > 200) {
                $scopeHtml = $am[1];
            } elseif (preg_match('/<main[^>]*>(.*?)<\/main>/is', $noScripts, $mm) && mb_strlen(strip_tags($mm[1]), 'UTF-8') > 200) {
                $scopeHtml = $mm[1];
            }
            $seenP = [];
            if (preg_match_all('/<p[^>]*>(.*?)<\/p>/is', $scopeHtml, $pm)) {
                foreach ($pm[1] as $rawP) {
                    $cleanP = $stripEmojisPhp(trim((string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($rawP), ENT_QUOTES | ENT_HTML5, 'UTF-8'))));
                    if (mb_strlen($cleanP, 'UTF-8') < 48 || preg_match($noisePattern, $cleanP)) {
                        continue;
                    }
                    $pKey = mb_strtolower(mb_substr($cleanP, 0, 60, 'UTF-8'), 'UTF-8');
                    if (isset($seenP[$pKey])) {
                        continue;
                    }
                    $seenP[$pKey] = true;
                    $paragraphs[] = $cleanP;
                    if (count($paragraphs) >= 6) {
                        break;
                    }
                }
            }
        }

        $bodyText = implode("\n\n", $paragraphs);
        if ($bodyText === '' && $description !== '') {
            $bodyText = $description;
        }
        if ($title === '' && $bodyText === '') {
            return null;
        }

        $dateFormatted = '';
        if ($ldDate !== '') {
            $ts = strtotime($ldDate);
            if ($ts !== false) {
                $dateFormatted = date('d/m/Y', $ts);
            }
        }

        $sourceLabel = $siteName !== '' ? $siteName : (string) preg_replace('/^www\./i', '', $host);
        $summaryOut = $description !== '' ? $description : ($paragraphs[0] ?? $title);
        if (mb_strlen($summaryOut, 'UTF-8') > 210) {
            $cut = mb_substr($summaryOut, 0, 207, 'UTF-8');
            $sp = mb_strrpos($cut, ' ', 0, 'UTF-8');
            $summaryOut = ($sp !== false && $sp > 100 ? mb_substr($cut, 0, $sp, 'UTF-8') : $cut) . '...';
        }

        return [
            'title' => $title !== '' ? $title : "Atualização de {$sourceLabel}",
            'summary' => $summaryOut,
            'paragraphs' => $paragraphs,
            'body' => mb_substr($bodyText !== '' ? $bodyText : $title, 0, 4800, 'UTF-8'),
            'imageUrl' => $imageUrl,
            'dateLabel' => $dateFormatted !== '' ? $dateFormatted : date('d/m/Y'),
            'sourceTitle' => $sourceLabel,
            'sourceUri' => $url,
        ];
    };

    $extractJsonFlexible = static function (string $text): mixed {
        $trimmed = trim($text);
        if (preg_match('/```(?:json)?\s*([\s\S]*?)```/i', $trimmed, $m)) {
            $trimmed = trim($m[1]);
        }
        $decoded = json_decode($trimmed, true);
        if (is_array($decoded)) {
            return $decoded;
        }
        $arrStart = strpos($trimmed, '[');
        $arrEnd = strrpos($trimmed, ']');
        if ($arrStart !== false && $arrEnd !== false && $arrEnd > $arrStart) {
            $slice = json_decode(substr($trimmed, $arrStart, $arrEnd - $arrStart + 1), true);
            if (is_array($slice)) {
                return $slice;
            }
        }
        $objStart = strpos($trimmed, '{');
        $objEnd = strrpos($trimmed, '}');
        if ($objStart !== false && $objEnd !== false && $objEnd > $objStart) {
            $slice = json_decode(substr($trimmed, $objStart, $objEnd - $objStart + 1), true);
            if (is_array($slice)) {
                return $slice;
            }
        }
        return null;
    };

    $fetchGoogleNewsRssPhp = static function (string $query, int $limit) use ($fetchPublicUrl, $cleanEditorialTitle): array {
        $rssUrl = 'https://news.google.com/rss/search?q=' . rawurlencode($query) . '&hl=pt-BR&gl=BR&ceid=BR:pt-419';
        $res = $fetchPublicUrl($rssUrl, 12);
        if (!$res['ok'] || $res['body'] === '') {
            return [];
        }
        $prevErr = libxml_use_internal_errors(true);
        $xml = simplexml_load_string($res['body']);
        libxml_clear_errors();
        libxml_use_internal_errors($prevErr);
        if (!$xml || !isset($xml->channel->item)) {
            return [];
        }
        $items = [];
        foreach ($xml->channel->item as $item) {
            $rawTitle = trim((string) $item->title);
            $sourceName = trim((string) ($item->source ?? 'Google Notícias'));
            $cleanTitle = $cleanEditorialTitle($rawTitle, $sourceName);
            if ($cleanTitle === '') {
                continue;
            }
            $link = trim((string) $item->link);
            $rawDesc = trim((string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags((string) $item->description), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
            // Remove trailing source name that Google News RSS appends inside <description>
            if ($sourceName !== '') {
                $rawDesc = trim((string) preg_replace('/(?:\s*[-–—|•:]\s*|\s+)' . preg_quote($sourceName, '/') . '\s*$/iu', '', $rawDesc));
            }
            $pubDate = trim((string) $item->pubDate);
            $ts = $pubDate !== '' ? strtotime($pubDate) : false;
            $dateLabel = $ts !== false ? date('d/m/Y', $ts) : date('d/m/Y');

            $items[] = [
                'title' => $cleanTitle,
                'link' => $link,
                'sourceName' => $sourceName !== '' ? $sourceName : 'Google Notícias',
                'description' => $rawDesc,
                'dateLabel' => $dateLabel,
            ];
            if (count($items) >= $limit) {
                break;
            }
        }
        return $items;
    };

    $callGeminiEndpoint = static function (string $endpoint, array $payload) use ($apiKey, $sanitizeErr): array {
        @set_time_limit(90);

        $encodedPayload = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encodedPayload === false) {
            return [
                'ok' => false,
                'statusOut' => 400,
                'upstreamStatus' => 0,
                'error' => 'Não foi possível serializar o payload enviado para a IA.',
                'details' => 'json_encode falhou',
                'curlErrno' => 0,
                'providerStatus' => null,
            ];
        }

        $ch = curl_init($endpoint);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => 75,
            CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'x-goog-api-key: ' . $apiKey,
            ],
            CURLOPT_POSTFIELDS => $encodedPayload,
        ]);

        $rawResponse = curl_exec($ch);
        $curlErrno = curl_errno($ch);
        $curlError = trim((string) curl_error($ch));
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($rawResponse === false || $httpCode < 200 || $httpCode >= 300) {
            if ($rawResponse === false) {
                $realCurlErr = $sanitizeErr($curlError !== '' ? $curlError : 'Erro desconhecido de conexão cURL.');
                $statusOut = $curlErrno === 28 ? 504 : 502;
                return [
                    'ok' => false,
                    'statusOut' => $statusOut,
                    'upstreamStatus' => $httpCode,
                    'error' => "Falha ao consultar o provedor de IA (cURL #{$curlErrno}): {$realCurlErr}",
                    'details' => $realCurlErr,
                    'curlErrno' => $curlErrno,
                    'providerStatus' => null,
                ];
            }

            $googleErr = json_decode((string) $rawResponse, true);
            $hasGoogleErrObj = is_array($googleErr) && isset($googleErr['error']) && is_array($googleErr['error']);
            $providerMessage = $sanitizeErr(
                $hasGoogleErrObj && is_string($googleErr['error']['message'] ?? null)
                    ? $googleErr['error']['message']
                    : ''
            );
            $providerStatus = $sanitizeErr(
                $hasGoogleErrObj && is_string($googleErr['error']['status'] ?? null)
                    ? $googleErr['error']['status']
                    : ''
            );

            if ($providerMessage === '') {
                $rawSnippet = $sanitizeErr(substr(trim((string) $rawResponse), 0, 300));
                $providerMessage = $rawSnippet !== '' ? $rawSnippet : "Resposta HTTP {$httpCode} sem detalhes.";
            }

            $statusOut = in_array($httpCode, [400, 401, 402, 403, 404, 429], true) ? $httpCode : 502;
            return [
                'ok' => false,
                'statusOut' => $statusOut,
                'upstreamStatus' => $httpCode,
                'error' => "Erro do provedor de IA (HTTP {$httpCode}): {$providerMessage}",
                'details' => $providerMessage,
                'curlErrno' => 0,
                'providerStatus' => $providerStatus !== '' ? $providerStatus : null,
            ];
        }

        return [
            'ok' => true,
            'decoded' => json_decode((string) $rawResponse, true),
            'httpCode' => $httpCode,
        ];
    };

    $validSeals = [
        'Break News', 'Urgente', 'Cidades', 'Política', 'Cotidiano',
        'Acidente', 'Transporte', 'Viagens', 'Catástrofe', 'Denúncia', 'Serviços',
        'Utilidade Pública', 'Desaparecido',
        'Religião', 'Curiosidades', 'Tempo', 'Esporte', 'Entretenimento', 'Lazer',
        'Fofoca', 'Horóscopo', 'Humor', 'Economia', 'Negócios', 'Emprego',
        'Oportunidades', 'Feira do Rolo', 'Segurança', 'Saúde', 'Educação', 'Geral',
    ];
    $validCities = [
        'Franco da Rocha', 'Caieiras', 'Francisco Morato', 'Cajamar', 'Mairiporã',
        'Regional CIMBAJU', 'Regional', 'Capital', 'Jundiaí', 'Campo Limpo',
        'Várzea Paulista', 'Atibaia', 'Campinas', 'São Paulo (Capital & RMSP)',
        'Brasil', 'Mundo', 'Outras Cidades',
    ];

    if ($action === 'scan-news') {
        $region = trim((string) ($body['territory'] ?? $body['region'] ?? 'Regional CIMBAJU'));
        $topics = trim((string) ($body['topics'] ?? $body['topic'] ?? 'infraestrutura, mobilidade, saúde, segurança, economia'));
        $sourceHint = trim((string) ($body['sourceHint'] ?? ''));
        $count = max(1, min(4, (int) ($body['count'] ?? 2)));

        $fetchedReference = null;
        if ($sourceHint !== '' && preg_match('/^https?:\/\//i', $sourceHint)) {
            $pageRes = $fetchPublicUrl($sourceHint, 12);
            if ($pageRes['ok'] && $pageRes['body'] !== '') {
                $fetchedReference = $extractHtmlArticle($pageRes['body'], $sourceHint);
            }
        }

        $runLiveFallback = static function (string $aiErrorMsg, int $upstreamStatus) use (
            $region,
            $topics,
            $sourceHint,
            $count,
            $fetchedReference,
            $fetchGoogleNewsRssPhp,
            $validCities,
            $normalizeFingerprint,
            $inferEditorialSealPhp,
            $inferCityPhp,
            $buildSocialHashtagsPhp,
            $stripEmojisPhp
        ): ?array {
            $articles = [];
            $sources = [];
            $seenFingerprints = [];
            $defaultCity = in_array($region, $validCities, true) ? $region : 'Regional CIMBAJU';

            $buildStructuredDraft = static function (
                string $cleanTitle,
                string $rawSummary,
                array $paragraphs,
                string $sourceTitle,
                string $sourceUri,
                string $dateLabel,
                string $imageUrl = ''
            ) use (
                $defaultCity,
                $normalizeFingerprint,
                $inferEditorialSealPhp,
                $inferCityPhp,
                $buildSocialHashtagsPhp,
                $stripEmojisPhp
            ): array {
                $fullContext = trim($cleanTitle . ' ' . $rawSummary . ' ' . implode(' ', $paragraphs));
                $seal = $inferEditorialSealPhp($fullContext);
                $detectedCity = $inferCityPhp($fullContext, $defaultCity);
                $titleFp = $normalizeFingerprint($cleanTitle);
                $summaryFp = $normalizeFingerprint($rawSummary);

                $isSummaryDuplicate = $summaryFp === ''
                    || $summaryFp === $titleFp
                    || str_starts_with($summaryFp, $titleFp)
                    || str_starts_with($titleFp, $summaryFp);

                if (!$isSummaryDuplicate && mb_strlen($rawSummary, 'UTF-8') >= 38) {
                    $finalSummary = $rawSummary;
                } elseif (count($paragraphs) > 0 && $normalizeFingerprint($paragraphs[0]) !== $titleFp) {
                    $firstSentence = preg_split('/(?<=[.!?])\s+/u', $paragraphs[0], 2)[0] ?? $paragraphs[0];
                    $finalSummary = trim($firstSentence);
                } else {
                    $finalSummary = "Confira os principais detalhes sobre {$cleanTitle}, em cobertura de {$seal} com repercussão em {$detectedCity}, segundo apuração publicada em {$dateLabel}.";
                }

                if (mb_strlen($finalSummary, 'UTF-8') > 200) {
                    $cut = mb_substr($finalSummary, 0, 197, 'UTF-8');
                    $sp = mb_strrpos($cut, ' ', 0, 'UTF-8');
                    $finalSummary = ($sp !== false && $sp > 90 ? mb_substr($cut, 0, $sp, 'UTF-8') : $cut) . '...';
                }

                $bodyParagraphs = [];
                if (count($paragraphs) >= 2) {
                    foreach ($paragraphs as $p) {
                        $cleanP = $stripEmojisPhp(trim($p));
                        if ($cleanP !== '' && $normalizeFingerprint($cleanP) !== $titleFp) {
                            $bodyParagraphs[] = $cleanP;
                        }
                    }
                    $bodyParagraphs[] = "As informações acima foram consolidadas a partir da publicação original de {$sourceTitle} ({$dateLabel}) pela redação do Portal Jornal FortNews. Revise os detalhes locais e inclua eventuais posicionamentos oficiais antes da publicação final.";
                } elseif (count($paragraphs) === 1 && mb_strlen($paragraphs[0], 'UTF-8') >= 80) {
                    $bodyParagraphs[] = $stripEmojisPhp(trim($paragraphs[0]));
                    $bodyParagraphs[] = "O tema envolve diretamente a pauta de {$seal} em {$detectedCity} e ganha destaque no monitoramento regional do Jornal FortNews em {$dateLabel}.";
                    $bodyParagraphs[] = "A redação recomenda validar informações complementares junto aos órgãos ou assessorias citadas antes da liberação definitiva no portal. Fonte de referência: {$sourceTitle}.";
                } else {
                    $lead = rtrim($cleanTitle, '.!?') . '. ';
                    $lead .= !$isSummaryDuplicate && mb_strlen($rawSummary, 'UTF-8') >= 38
                        ? rtrim($rawSummary, '.!?') . '.'
                        : "O assunto ganhou destaque na editoria de {$seal} com impacto direto para {$detectedCity}, conforme registro divulgado por {$sourceTitle} em {$dateLabel}.";
                    $bodyParagraphs[] = $lead;
                    $bodyParagraphs[] = "O acompanhamento foi captado em tempo real pelo sistema de monitoramento editorial do Portal Jornal FortNews para subsidiar a cobertura local e regional, reunindo os principais fatos publicados sobre o tema.";
                    $bodyParagraphs[] = "Antes da publicação definitiva no site e nas redes sociais, a equipe editorial pode complementar a reportagem com dados locais, horários atualizados ou nota oficial dos envolvidos. Crédito de apuração inicial: {$sourceTitle} ({$dateLabel}).";
                }

                $titleWords = preg_split('/\s+/u', $cleanTitle) ?: [];
                $overlay = implode(' ', array_slice($titleWords, 0, 8));
                if (count($titleWords) > 8) {
                    $overlay .= '...';
                }

                $hashtags = $buildSocialHashtagsPhp($detectedCity, $seal);
                $caption = $stripEmojisPhp(
                    mb_strtoupper($cleanTitle, 'UTF-8') . "\n\n"
                    . $finalSummary . "\n\n"
                    . "Acompanhe a cobertura completa e atualizada no Portal Jornal FortNews (jornalfortnews.com.br)."
                );

                $visualNote = $imageUrl !== ''
                    ? "Card editorial FortNews ({$seal}) utilizando a foto capturada da matéria original, manchete em caixa alta e selo regional de {$detectedCity}."
                    : "Card editorial FortNews ({$seal}) com imagem de destaque relacionada a {$detectedCity}, manchete em caixa alta e identidade laranja oficial (#fa6607).";

                $src = ['title' => $sourceTitle, 'uri' => $sourceUri];
                $itemOut = [
                    'title' => $cleanTitle,
                    'summary' => $finalSummary,
                    'body' => implode("\n\n", $bodyParagraphs),
                    'suggestedSeal' => $seal,
                    'city' => $detectedCity,
                    'sources' => [$src],
                    'socialCreative' => [
                        'headlineOverlay' => $overlay,
                        'instagramCaption' => $caption,
                        'storyCta' => 'Leia a matéria completa em jornalfortnews.com.br',
                        'hashtags' => $hashtags,
                        'visualDirection' => $visualNote,
                    ],
                ];
                if ($imageUrl !== '') {
                    $itemOut['imageUrl'] = $imageUrl;
                }
                return $itemOut;
            };

            if (is_array($fetchedReference)) {
                $fp = $normalizeFingerprint($fetchedReference['title']);
                if ($fp !== '') {
                    $seenFingerprints[$fp] = true;
                }
                $src = ['title' => $fetchedReference['sourceTitle'], 'uri' => $fetchedReference['sourceUri']];
                $sources[] = $src;
                $articles[] = $buildStructuredDraft(
                    $fetchedReference['title'],
                    $fetchedReference['summary'],
                    is_array($fetchedReference['paragraphs'] ?? null) ? $fetchedReference['paragraphs'] : [],
                    $fetchedReference['sourceTitle'],
                    $fetchedReference['sourceUri'],
                    (string) ($fetchedReference['dateLabel'] ?? date('d/m/Y')),
                    (string) ($fetchedReference['imageUrl'] ?? '')
                );
            }

            $remaining = max(0, $count - count($articles));
            if ($remaining > 0) {
                $fetchLimit = $remaining + 5;
                $geoTerms = $region === 'Regional CIMBAJU'
                    ? '"Franco da Rocha" OR Caieiras OR "Francisco Morato" OR Cajamar OR Mairiporã'
                    : "\"{$region}\"";
                $topicParts = array_slice(array_values(array_filter(array_map('trim', preg_split('/[,;]+/', $topics) ?: []))), 0, 3);
                $hintQuery = ($sourceHint !== '' && !preg_match('/^https?:\/\//i', $sourceHint)) ? $sourceHint : '';
                $primaryQuery = trim($geoTerms . (count($topicParts) > 0 ? ' (' . implode(' OR ', $topicParts) . ')' : '') . ($hintQuery !== '' ? ' ' . $hintQuery : ''));

                $rssItems = $fetchGoogleNewsRssPhp($primaryQuery, $fetchLimit);
                if (count($rssItems) < $remaining) {
                    $extra = $fetchGoogleNewsRssPhp("{$region} notícias", $fetchLimit);
                    $rssItems = array_merge($rssItems, $extra);
                }
                if (count($rssItems) < $remaining) {
                    $extra2 = $fetchGoogleNewsRssPhp('Franco da Rocha Caieiras Cajamar notícias', $fetchLimit);
                    $rssItems = array_merge($rssItems, $extra2);
                }

                foreach ($rssItems as $item) {
                    if (count($articles) >= $count) {
                        break;
                    }
                    $fp = $normalizeFingerprint($item['title']);
                    if ($fp === '') {
                        continue;
                    }
                    $isDup = false;
                    foreach (array_keys($seenFingerprints) as $existingFp) {
                        if ($existingFp === $fp || str_contains($existingFp, $fp) || str_contains($fp, $existingFp)) {
                            $isDup = true;
                            break;
                        }
                    }
                    if ($isDup) {
                        continue;
                    }
                    $seenFingerprints[$fp] = true;
                    $src = ['title' => $item['sourceName'], 'uri' => $item['link']];
                    $sources[] = $src;
                    $articles[] = $buildStructuredDraft(
                        $item['title'],
                        $item['description'],
                        [],
                        $item['sourceName'],
                        $item['link'],
                        $item['dateLabel'],
                        ''
                    );
                }
            }

            if (count($articles) === 0) {
                return null;
            }

            return [
                'articles' => $articles,
                'sources' => array_slice($sources, 0, 6),
                'scannedAt' => date('d/m/Y H:i'),
                'engine' => 'google-news-live',
                'notice' => 'Extração realizada ao vivo via portal/Google Notícias porque o Gemini retornou erro.',
                'aiError' => $aiErrorMsg,
                'upstreamStatus' => $upstreamStatus,
            ];
        };

        if ($apiKey === '') {
            $missingKeyErr = 'GEMINI_API_KEY não configurada no servidor PHP (api/config.php).';
            $fallback = $runLiveFallback($missingKeyErr, 0);
            if ($fallback !== null) {
                jsonResponse(200, $fallback);
            }
            jsonResponse(503, ['error' => $missingKeyErr, 'upstreamStatus' => 0]);
        }

        $refContext = '';
        if (is_array($fetchedReference)) {
            $refContext = "\n\nCONTEÚDO REAL EXTRAÍDO DO LINK DE REFERÊNCIA ({$fetchedReference['sourceUri']}):\n"
                . "Título original: {$fetchedReference['title']}\n"
                . "Resumo: {$fetchedReference['summary']}\n"
                . "Texto: {$fetchedReference['body']}\n"
                . "Reescreva em linguagem jornalística original e clara para o Portal Jornal FortNews (sem copiar literalmente) mantendo fidelidade aos fatos.";
        } elseif ($sourceHint !== '') {
            $refContext = "\n- Foco/Fonte/Referência adicional solicitada pelo editor: \"{$sourceHint}\"";
        }

        $prompt = "Você é editor-chefe do Jornal FortNews (CIMBAJU). Pesquise notícias atuais sobre \"{$region}\" e temas \"{$topics}\".{$refContext}\n\n"
            . "Retorne EXCLUSIVAMENTE um JSON Array válido com {$count} objetos contendo: title, summary, body (3 a 4 parágrafos separados por \\n\\n), "
            . "suggestedSeal (escolha exatamente um entre: " . implode(', ', $validSeals) . "), "
            . "city (escolha exatamente um entre: " . implode(', ', $validCities) . ") e "
            . "socialCreative (headlineOverlay, instagramCaption, storyCta, hashtags, visualDirection). Sem emojis nas legendas.";

        $attempts = [
            [
                'endpoint' => 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
                'payload' => [
                    'contents' => [['parts' => [['text' => $prompt]]]],
                    'tools' => [['google_search' => new stdClass()]],
                ],
            ],
        ];
        if (is_array($fetchedReference)) {
            $attempts[] = [
                'endpoint' => 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
                'payload' => [
                    'contents' => [['parts' => [['text' => $prompt]]]],
                    'generationConfig' => ['responseMimeType' => 'application/json'],
                ],
            ];
        }

        $lastErr = null;
        $geminiResult = null;
        foreach ($attempts as $attempt) {
            $res = $callGeminiEndpoint($attempt['endpoint'], $attempt['payload']);
            if ($res['ok']) {
                $geminiResult = $res;
                break;
            }
            $lastErr = $res;
            // Se erro de chave/permissão/cota, não adianta repetir o mesmo endpoint
            if (in_array((int) ($res['upstreamStatus'] ?? 0), [401, 402, 403, 429], true)) {
                break;
            }
        }

        if ($geminiResult === null) {
            $errMsg = (string) ($lastErr['error'] ?? 'Falha ao consultar o provedor de IA.');
            $upStatus = (int) ($lastErr['upstreamStatus'] ?? 0);
            $fallback = $runLiveFallback($errMsg, $upStatus);
            if ($fallback !== null) {
                jsonResponse(200, $fallback);
            }
            jsonResponse((int) ($lastErr['statusOut'] ?? 502), [
                'error' => $errMsg,
                'details' => (string) ($lastErr['details'] ?? $errMsg),
                'upstreamStatus' => $upStatus,
                'providerStatus' => $lastErr['providerStatus'] ?? null,
                'curlErrno' => (int) ($lastErr['curlErrno'] ?? 0),
            ]);
        }

        $decoded = is_array($geminiResult['decoded'] ?? null) ? $geminiResult['decoded'] : [];
        $parts = $decoded['candidates'][0]['content']['parts'] ?? [];
        $textOut = '';
        foreach ($parts as $part) {
            if (isset($part['text'])) {
                $textOut .= (string) $part['text'];
            }
        }

        $groundingChunks = $decoded['candidates'][0]['groundingMetadata']['groundingChunks'] ?? [];
        $sources = [];
        if (is_array($fetchedReference)) {
            $sources[] = ['title' => $fetchedReference['sourceTitle'], 'uri' => $fetchedReference['sourceUri']];
        }
        if (is_array($groundingChunks)) {
            foreach ($groundingChunks as $chunk) {
                $uri = trim((string) ($chunk['web']['uri'] ?? ''));
                if ($uri !== '') {
                    $sources[] = [
                        'title' => trim((string) ($chunk['web']['title'] ?? 'Fonte verificada na web')),
                        'uri' => $uri,
                    ];
                }
                if (count($sources) >= 6) {
                    break;
                }
            }
        }

        $parsedJson = $extractJsonFlexible($textOut);
        $rawArticles = is_array($parsedJson)
            ? (isset($parsedJson['articles']) && is_array($parsedJson['articles']) ? $parsedJson['articles'] : $parsedJson)
            : [];
        if (is_array($rawArticles) && isset($rawArticles['title'])) {
            $rawArticles = [$rawArticles];
        }

        $resolvedFallbackCity = in_array($region, $validCities, true) ? $region : 'Regional CIMBAJU';
        $normalizedArticles = [];
        if (is_array($rawArticles)) {
            foreach ($rawArticles as $idx => $art) {
                if (!is_array($art)) {
                    continue;
                }
                $artTitle = trim((string) ($art['title'] ?? ''));
                if ($artTitle === '') {
                    continue;
                }
                $artSummary = trim((string) ($art['summary'] ?? $artTitle));
                $artBody = trim((string) ($art['body'] ?? $artSummary));
                $artSeal = (string) ($art['suggestedSeal'] ?? 'Cidades');
                if (!in_array($artSeal, $validSeals, true)) {
                    $artSeal = 'Cidades';
                }
                $artCity = (string) ($art['city'] ?? $resolvedFallbackCity);
                if (!in_array($artCity, $validCities, true)) {
                    $artCity = $resolvedFallbackCity;
                }
                $sc = is_array($art['socialCreative'] ?? null) ? $art['socialCreative'] : [];
                $itemOut = [
                    'title' => $artTitle,
                    'summary' => $artSummary,
                    'body' => $artBody,
                    'suggestedSeal' => $artSeal,
                    'city' => $artCity,
                    'sources' => $sources,
                    'socialCreative' => [
                        'headlineOverlay' => trim((string) ($sc['headlineOverlay'] ?? mb_substr($artTitle, 0, 64, 'UTF-8'))),
                        'instagramCaption' => $stripEmojisPhp((string) ($sc['instagramCaption'] ?? "{$artTitle}\n\n{$artSummary}\n\nAcompanhe no Portal Jornal FortNews.")),
                        'storyCta' => trim((string) ($sc['storyCta'] ?? 'Leia em jornalfortnews.com.br')),
                        'hashtags' => $stripEmojisPhp((string) ($sc['hashtags'] ?? '#JornalFortNews #GrupoFortMidia #CIMBAJU #Noticias')),
                        'visualDirection' => trim((string) ($sc['visualDirection'] ?? 'Card editorial FortNews com foto em destaque.')),
                    ],
                ];
                if ($idx === 0 && is_array($fetchedReference) && $fetchedReference['imageUrl'] !== '') {
                    $itemOut['imageUrl'] = $fetchedReference['imageUrl'];
                }
                $normalizedArticles[] = $itemOut;
            }
        }

        if (count($normalizedArticles) === 0) {
            $fallback = $runLiveFallback('A IA retornou texto fora do formato JSON esperado.', 200);
            if ($fallback !== null) {
                jsonResponse(200, $fallback);
            }
            jsonResponse(502, [
                'error' => 'Não foi possível estruturar os rascunhos retornados pela IA. Tente novamente.',
                'upstreamStatus' => 200,
            ]);
        }

        jsonResponse(200, [
            'articles' => $normalizedArticles,
            'sources' => $sources,
            'scannedAt' => date('d/m/Y H:i'),
        ]);
    }

    if ($apiKey === '') {
        jsonResponse(503, [
            'error' => 'GEMINI_API_KEY não configurada no servidor PHP (api/config.php / variável de ambiente).',
            'upstreamStatus' => 0,
        ]);
    }

    if ($action === 'generate-ticker') {
        $region = trim((string) ($body['region'] ?? $body['territory'] ?? 'Regional CIMBAJU, São Paulo e Brasil'));
        $prompt = "Você é editor de plantão do Portal Jornal FortNews. Gere 6 legendas curtas (máx 98 caracteres cada) com tag em maiúsculo (ex: CIMBAJU:, URGENTE:, ECONOMIA:) para a barra circulante sobre \"{$region}\". Retorne exclusivamente um JSON Array de strings.";
        $geminiEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
        $payload = [
            'contents' => [['parts' => [['text' => $prompt]]]],
            'tools' => [['google_search' => new stdClass()]],
        ];
    } elseif ($action === 'generate-social-caption') {
        $platform = $stripEmojisPhp(substr((string) ($body['platform'] ?? 'Instagram Feed'), 0, 60));
        $tone = $stripEmojisPhp(substr((string) ($body['tone'] ?? 'Jornalístico / Direto'), 0, 60));
        $brand = $stripEmojisPhp(substr((string) ($body['brand'] ?? 'Jornal FortNews'), 0, 80));
        $headline = $stripEmojisPhp(substr((string) ($body['headline'] ?? ''), 0, 260));
        $subtitle = $stripEmojisPhp(substr((string) ($body['subtitle'] ?? ''), 0, 600));
        $city = $stripEmojisPhp(substr((string) ($body['city'] ?? 'Regional CIMBAJU'), 0, 80));
        $category = $stripEmojisPhp(substr((string) ($body['category'] ?? 'Notícias'), 0, 60));
        $details = $stripEmojisPhp(substr((string) ($body['details'] ?? ''), 0, 1200));
        $ctaLink = $stripEmojisPhp(substr((string) ($body['ctaLink'] ?? 'jornalfortnews.com.br'), 0, 180));
        $hashtagCount = max(3, min(20, (int) ($body['hashtagCount'] ?? 8)));

        if ($headline === '' && $subtitle === '' && $details === '') {
            jsonResponse(400, ['error' => 'Informe ao menos um título, resumo ou briefing para gerar a legenda.']);
        }

        $prompt = "Você é redator sênior de redes sociais do Grupo FortMídia e do Portal Jornal FortNews (CIMBAJU).\n"
            . "REGRAS OBRIGATÓRIAS:\n"
            . "1. Escreva em Português do Brasil claro e profissional.\n"
            . "2. NUNCA utilize emojis, emoticons ou símbolos gráficos em nenhuma parte da legenda ou das hashtags.\n"
            . "3. Não use asteriscos de Markdown e não coloque hashtags dentro da legenda.\n"
            . "4. Retorne EXCLUSIVAMENTE um JSON válido com as chaves \"caption\" (string) e \"hashtags\" (array com exatamente {$hashtagCount} strings iniciadas por #).\n\n"
            . "Dados da publicação:\n"
            . "- Rede social: {$platform}\n"
            . "- Tom de voz: {$tone}\n"
            . "- Marca: {$brand}\n"
            . "- Cidade/Região: {$city}\n"
            . "- Editoria/Selo: {$category}\n"
            . "- Título/Tema: {$headline}\n"
            . "- Resumo: {$subtitle}\n"
            . "- Informações adicionais: {$details}\n"
            . "- Link/CTA: {$ctaLink}";

        $geminiEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
        $payload = [
            'contents' => [['parts' => [['text' => $prompt]]]],
            'generationConfig' => [
                'responseMimeType' => 'application/json',
            ],
        ];
    } elseif ($action === 'transcribe-audio') {
        $audioBase64 = trim((string) ($body['audioBase64'] ?? ''));
        $mimeType = trim((string) ($body['mimeType'] ?? 'audio/webm'));
        $formatAsArticle = !empty($body['formatAsArticle']);
        $city = trim((string) ($body['city'] ?? 'Franco da Rocha'));

        if ($audioBase64 === '') {
            jsonResponse(400, ['error' => 'Nenhum áudio foi enviado para transcrição.']);
        }
        $cleanBase64 = (string) preg_replace('/^data:[^;]+;base64,/i', '', $audioBase64);
        $cleanMime = explode(';', $mimeType)[0] ?: 'audio/webm';

        $prompt = $formatAsArticle
            ? "Transcreva fielmente este áudio em Português do Brasil e estruture também como matéria jornalística para o Portal Jornal FortNews ({$city}). Retorne EXCLUSIVAMENTE JSON válido com as chaves: transcript (string), title (string em MAIÚSCULAS), summary (string), body (string com parágrafos separados por \\n\\n) e suggestedSeal (escolha um entre: " . implode(', ', $validSeals) . ")."
            : 'Transcreva fielmente o conteúdo falado neste áudio em Português do Brasil, com pontuação e ortografia corretas. Retorne EXCLUSIVAMENTE JSON válido no formato {"transcript": "..."}.';

        $geminiEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
        $payload = [
            'contents' => [[
                'parts' => [
                    ['inlineData' => ['mimeType' => $cleanMime, 'data' => $cleanBase64]],
                    ['text' => $prompt],
                ],
            ]],
            'generationConfig' => [
                'responseMimeType' => 'application/json',
            ],
        ];
    } else {
        $customPrompt = trim((string) ($body['prompt'] ?? 'Estúdio moderno de podcast jornalístico com iluminação laranja e dourada, sem textos'));
        $geminiEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent';
        $payload = [
            'contents' => [['parts' => [['text' => $customPrompt]]]],
        ];
    }

    $geminiResult = $callGeminiEndpoint($geminiEndpoint, $payload);
    if (!$geminiResult['ok']) {
        jsonResponse((int) ($geminiResult['statusOut'] ?? 502), [
            'error' => (string) ($geminiResult['error'] ?? 'Falha ao consultar o provedor de IA.'),
            'details' => (string) ($geminiResult['details'] ?? ''),
            'upstreamStatus' => (int) ($geminiResult['upstreamStatus'] ?? 0),
            'providerStatus' => $geminiResult['providerStatus'] ?? null,
            'curlErrno' => (int) ($geminiResult['curlErrno'] ?? 0),
        ]);
    }

    $decoded = is_array($geminiResult['decoded'] ?? null) ? $geminiResult['decoded'] : [];
    $parts = $decoded['candidates'][0]['content']['parts'] ?? [];
    $textOut = '';
    $imageDataUrl = '';
    foreach ($parts as $part) {
        if (isset($part['text'])) {
            $textOut .= (string) $part['text'];
        }
        if (isset($part['inlineData']['data'])) {
            $mime = (string) ($part['inlineData']['mimeType'] ?? 'image/png');
            $imageDataUrl = 'data:' . $mime . ';base64,' . $part['inlineData']['data'];
        }
    }

    if ($action === 'generate-thumbnail') {
        if ($imageDataUrl === '') {
            jsonResponse(502, ['error' => 'A IA não retornou uma imagem válida.']);
        }
        jsonResponse(200, ['imageUrl' => $imageDataUrl, 'generatedAt' => date('d/m/Y H:i')]);
    }

    $parsedJson = $extractJsonFlexible($textOut);

    if ($action === 'transcribe-audio') {
        $transcript = is_array($parsedJson)
            ? trim((string) ($parsedJson['transcript'] ?? ''))
            : trim($textOut);
        if ($transcript === '') {
            jsonResponse(502, ['error' => 'Não foi possível transcrever fala inteligível no áudio enviado.']);
        }
        $out = [
            'transcript' => $transcript,
            'transcribedAt' => date('d/m/Y H:i'),
        ];
        if (!empty($body['formatAsArticle']) && is_array($parsedJson)) {
            $seal = (string) ($parsedJson['suggestedSeal'] ?? 'Cidades');
            if (!in_array($seal, $validSeals, true)) {
                $seal = 'Cidades';
            }
            $out['article'] = [
                'title' => trim((string) ($parsedJson['title'] ?? '')),
                'summary' => trim((string) ($parsedJson['summary'] ?? '')),
                'body' => trim((string) ($parsedJson['body'] ?? $transcript)),
                'suggestedSeal' => $seal,
            ];
        }
        jsonResponse(200, $out);
    }

    if ($action === 'generate-social-caption') {
        if (!is_array($parsedJson)) {
            jsonResponse(502, ['error' => 'A IA retornou um formato inválido ao gerar a legenda.']);
        }
        $captionText = str_replace('**', '', $stripEmojisPhp((string) ($parsedJson['caption'] ?? '')));
        $rawTags = $parsedJson['hashtags'] ?? [];
        if (is_string($rawTags)) {
            $rawTags = preg_split('/[\s,;]+/', $rawTags) ?: [];
        }
        $normalizedTags = [];
        $seenTags = [];
        if (is_array($rawTags)) {
            foreach ($rawTags as $tag) {
                $t = preg_replace('/[^0-9A-Za-zÀ-ÖØ-öø-ÿ_]/u', '', ltrim($stripEmojisPhp((string) $tag), '#'));
                if ($t === null || strlen($t) < 2) {
                    continue;
                }
                $key = mb_strtolower($t, 'UTF-8');
                if (isset($seenTags[$key])) {
                    continue;
                }
                $seenTags[$key] = true;
                $normalizedTags[] = '#' . $t;
            }
        }
        if ($captionText === '') {
            jsonResponse(502, ['error' => 'Não foi possível gerar o texto da legenda.']);
        }
        jsonResponse(200, [
            'caption' => $captionText,
            'hashtags' => implode(' ', $normalizedTags),
            'hashtagList' => $normalizedTags,
            'generatedAt' => date('d/m/Y H:i'),
        ]);
    }

    jsonResponse(200, [
        'items' => is_array($parsedJson) ? array_values($parsedJson) : [],
        'generatedAt' => date('d/m/Y H:i'),
    ]);
}

// ============================================================================
// ROTAS DE STATUS / FALLBACK DO INSTAGRAM DIRECT PUBLISH (META GRAPH API)
// ============================================================================
if ($routePath === '/auth/instagram/status' && $method === 'GET') {
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'fortmidia.com.br');
    $baseOrigin = $scheme . '://' . $host;
    jsonResponse(200, [
        'configured' => false,
        'connected' => false,
        'connectedAt' => null,
        'accounts' => [],
        'callbackUrl' => $baseOrigin . '/auth/callback',
        'appUrl' => $baseOrigin,
    ]);
}

if ($routePath === '/auth/instagram/url' && $method === 'GET') {
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'fortmidia.com.br');
    $baseOrigin = $scheme . '://' . $host;
    jsonResponse(400, [
        'error' => 'Publicação automática via Meta Graph API requer META_APP_ID e META_APP_SECRET configurados no servidor. Você pode baixar a arte pronta e copiar a legenda abaixo.',
        'callbackUrl' => $baseOrigin . '/auth/callback',
    ]);
}

if ($routePath === '/auth/instagram/logout' && $method === 'POST') {
    jsonResponse(200, ['ok' => true]);
}

if ($routePath === '/instagram/publish' && $method === 'POST') {
    jsonResponse(400, [
        'error' => 'Conecte uma conta Profissional do Instagram com META_APP_ID e META_APP_SECRET configurados para publicar automaticamente.',
    ]);
}

// ============================================================================
// COMENTÁRIOS & CURTIDAS ("GOSTEI") NAS MATÉRIAS DO FORTNEWS
// ============================================================================
if ($resource === 'comentarios' || $resource === 'curtidas') {
    $pdo = getPdo($config);

    // Criação automática das tabelas MySQL caso ainda não existam
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS `article_comments` (
            `id` VARCHAR(80) NOT NULL PRIMARY KEY,
            `article_id` VARCHAR(120) NOT NULL,
            `article_title` VARCHAR(255) NOT NULL DEFAULT "",
            `author_name` VARCHAR(100) NOT NULL,
            `author_city` VARCHAR(80) DEFAULT NULL,
            `author_email` VARCHAR(160) DEFAULT NULL,
            `content` TEXT NOT NULL,
            `status` VARCHAR(32) NOT NULL DEFAULT "Pendente",
            `created_at_label` VARCHAR(40) NOT NULL,
            `moderated_at_label` VARCHAR(40) DEFAULT NULL,
            `moderated_by` VARCHAR(120) DEFAULT NULL,
            `moderation_notes` TEXT DEFAULT NULL,
            `official_reply` TEXT DEFAULT NULL,
            `replied_by` VARCHAR(120) DEFAULT NULL,
            `replied_at_label` VARCHAR(40) DEFAULT NULL,
            `submitter_ip_hash` CHAR(64) DEFAULT NULL,
            `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_comments_article_status` (`article_id`, `status`),
            INDEX `idx_comments_status_ts` (`status`, `created_ts`),
            INDEX `idx_comments_ip_ts` (`submitter_ip_hash`, `created_ts`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS `article_likes` (
            `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `article_id` VARCHAR(120) NOT NULL,
            `voter_hash` CHAR(64) NOT NULL,
            `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_article_voter` (`article_id`, `voter_hash`),
            INDEX `idx_likes_article` (`article_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    $formatComment = static function (array $r, bool $includePrivate): array {
        $item = [
            'id' => (string) $r['id'],
            'articleId' => (string) $r['article_id'],
            'articleTitle' => (string) ($r['article_title'] ?? ''),
            'authorName' => (string) $r['author_name'],
            'content' => (string) $r['content'],
            'status' => (string) $r['status'],
            'createdAt' => (string) $r['created_at_label'],
        ];
        if (!empty($r['author_city'])) {
            $item['authorCity'] = (string) $r['author_city'];
        }
        if (!empty($r['official_reply'])) {
            $item['officialReply'] = (string) $r['official_reply'];
            if (!empty($r['replied_by'])) $item['repliedBy'] = (string) $r['replied_by'];
            if (!empty($r['replied_at_label'])) $item['repliedAt'] = (string) $r['replied_at_label'];
        }
        if ($includePrivate) {
            if (!empty($r['author_email'])) $item['authorEmail'] = (string) $r['author_email'];
            if (!empty($r['moderated_at_label'])) $item['moderatedAt'] = (string) $r['moderated_at_label'];
            if (!empty($r['moderated_by'])) $item['moderatedBy'] = (string) $r['moderated_by'];
            if (!empty($r['moderation_notes'])) $item['moderationNotes'] = (string) $r['moderation_notes'];
        }
        return $item;
    };

    $loadLikesMap = static function (PDO $db): array {
        $rows = $db->query('SELECT article_id, COUNT(*) AS cnt FROM article_likes GROUP BY article_id')->fetchAll();
        $map = [];
        foreach ($rows as $row) {
            $map[(string) $row['article_id']] = (int) $row['cnt'];
        }
        return $map;
    };

    // POST /api/curtidas — alterna "Gostei" na matéria
    if ($resource === 'curtidas' && $method === 'POST') {
        $b = readJsonBody();
        $articleId = trim(substr((string) ($b['articleId'] ?? ''), 0, 120));
        $action = (string) ($b['action'] ?? 'like');
        $visitorKey = trim(substr((string) ($b['visitorKey'] ?? ''), 0, 120));

        if ($articleId === '') {
            jsonResponse(400, ['error' => 'Matéria inválida para curtida.']);
        }
        if ($action !== 'like' && $action !== 'unlike') {
            $action = 'like';
        }

        $ipRaw = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
        $voterHash = hash('sha256', ($visitorKey !== '' ? $visitorKey : $ipRaw) . '|fortnews-like|' . $articleId);

        if ($action === 'unlike') {
            $del = $pdo->prepare('DELETE FROM article_likes WHERE article_id = :aid AND voter_hash = :vh');
            $del->execute([':aid' => $articleId, ':vh' => $voterHash]);
            $liked = false;
        } else {
            $ins = $pdo->prepare('INSERT IGNORE INTO article_likes (article_id, voter_hash) VALUES (:aid, :vh)');
            $ins->execute([':aid' => $articleId, ':vh' => $voterHash]);
            $liked = true;
        }

        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM article_likes WHERE article_id = :aid');
        $cntStmt->execute([':aid' => $articleId]);
        $count = (int) $cntStmt->fetchColumn();

        jsonResponse(200, [
            'ok' => true,
            'articleId' => $articleId,
            'count' => $count,
            'liked' => $liked,
        ]);
    }

    // GET /api/comentarios (público = apenas Aprovados + curtidas; admin = todos + PII para moderação)
    if ($resource === 'comentarios' && $method === 'GET') {
        $isAdminScope = ($_GET['scope'] ?? '') === 'admin';
        $likesMap = $loadLikesMap($pdo);

        if ($isAdminScope) {
            requireAuth($pdo);
            $rows = $pdo->query('SELECT * FROM article_comments ORDER BY created_ts DESC LIMIT 500')->fetchAll();
            jsonResponse(200, [
                'comments' => array_map(fn($r) => $formatComment($r, true), $rows),
                'likes' => $likesMap,
            ]);
        }

        $stmt = $pdo->prepare("SELECT * FROM article_comments WHERE status = 'Aprovado' ORDER BY created_ts DESC LIMIT 400");
        $stmt->execute();
        $rows = $stmt->fetchAll();
        jsonResponse(200, [
            'comments' => array_map(fn($r) => $formatComment($r, false), $rows),
            'likes' => $likesMap,
        ]);
    }

    // POST /api/comentarios — envio público (sempre entra como Pendente para moderação no CRM)
    if ($resource === 'comentarios' && $method === 'POST') {
        $b = readJsonBody();
        if (trim((string) ($b['websiteHp'] ?? '')) !== '') {
            jsonResponse(400, ['error' => 'Envio bloqueado pela proteção anti-spam.']);
        }

        $articleId = trim(substr((string) ($b['articleId'] ?? ''), 0, 120));
        $articleTitle = trim(substr((string) ($b['articleTitle'] ?? ''), 0, 240));
        $authorName = trim(substr(preg_replace('/[\x00-\x1F\x7F]/u', '', (string) ($b['authorName'] ?? '')) ?? '', 0, 80));
        $authorCity = trim(substr(preg_replace('/[\x00-\x1F\x7F]/u', '', (string) ($b['authorCity'] ?? '')) ?? '', 0, 60));
        $authorEmail = trim(substr((string) ($b['authorEmail'] ?? ''), 0, 120));
        $content = trim(substr(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', (string) ($b['content'] ?? '')) ?? '', 0, 1000));

        if ($articleId === '') {
            jsonResponse(400, ['error' => 'Matéria inválida para comentário.']);
        }
        if (mb_strlen($authorName, 'UTF-8') < 2) {
            jsonResponse(400, ['error' => 'Informe seu nome (mínimo 2 caracteres).']);
        }
        if (mb_strlen($content, 'UTF-8') < 3) {
            jsonResponse(400, ['error' => 'Escreva um comentário com pelo menos 3 caracteres.']);
        }
        if ($authorEmail !== '' && !filter_var($authorEmail, FILTER_VALIDATE_EMAIL)) {
            jsonResponse(400, ['error' => 'O e-mail informado não parece válido.']);
        }

        $ipRaw = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
        $ipHash = hash('sha256', $ipRaw . '|fortnews-comments');

        $rlStmt = $pdo->prepare(
            'SELECT COUNT(*) FROM article_comments WHERE submitter_ip_hash = :ip AND created_ts >= (NOW() - INTERVAL 1 HOUR)'
        );
        $rlStmt->execute([':ip' => $ipHash]);
        if ((int) $rlStmt->fetchColumn() >= 10) {
            jsonResponse(429, ['error' => 'Limite temporário de comentários atingido. Aguarde alguns minutos.']);
        }

        $id = 'cmt-' . time() . '-' . bin2hex(random_bytes(4));
        $createdAtLabel = date('d/m/Y · H:i');

        $ins = $pdo->prepare(
            'INSERT INTO article_comments
                (id, article_id, article_title, author_name, author_city, author_email, content, status, created_at_label, submitter_ip_hash)
             VALUES
                (:id, :aid, :atitle, :aname, :acity, :aemail, :content, :status, :clabel, :iphash)'
        );
        $ins->execute([
            ':id' => $id,
            ':aid' => $articleId,
            ':atitle' => $articleTitle,
            ':aname' => $authorName,
            ':acity' => $authorCity !== '' ? $authorCity : null,
            ':aemail' => $authorEmail !== '' ? $authorEmail : null,
            ':content' => $content,
            ':status' => 'Pendente',
            ':clabel' => $createdAtLabel,
            ':iphash' => $ipHash,
        ]);

        jsonResponse(201, [
            'ok' => true,
            'item' => [
                'id' => $id,
                'articleId' => $articleId,
                'articleTitle' => $articleTitle,
                'authorName' => $authorName,
                'authorCity' => $authorCity !== '' ? $authorCity : null,
                'content' => $content,
                'status' => 'Pendente',
                'createdAt' => $createdAtLabel,
            ],
        ]);
    }

    // PUT /api/comentarios/{id} — moderação no CRM (Aprovar / Rejeitar / Spam / Resposta Oficial)
    if ($resource === 'comentarios' && $method === 'PUT' && $subResource) {
        $authUser = requireAuth($pdo);
        $b = readJsonBody();
        $targetId = $subResource;

        $stmt = $pdo->prepare('SELECT * FROM article_comments WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $targetId]);
        $existing = $stmt->fetch();
        if (!$existing) {
            jsonResponse(404, ['error' => 'Comentário não encontrado.']);
        }

        $allowedStatuses = ['Pendente', 'Aprovado', 'Rejeitado', 'Spam'];
        $nextStatus = isset($b['status']) && in_array((string) $b['status'], $allowedStatuses, true)
            ? (string) $b['status']
            : (string) $existing['status'];
        $nextNotes = array_key_exists('moderationNotes', $b)
            ? trim(substr((string) ($b['moderationNotes'] ?? ''), 0, 500))
            : (string) ($existing['moderation_notes'] ?? '');
        $nextReply = array_key_exists('officialReply', $b)
            ? trim(substr((string) ($b['officialReply'] ?? ''), 0, 1000))
            : (string) ($existing['official_reply'] ?? '');
        $moderatorName = (string) ($authUser['name'] ?? 'Redação FortNews');
        $nowLabel = date('d/m/Y · H:i');

        $repliedBy = $nextReply !== ''
            ? trim(substr((string) ($b['repliedBy'] ?? ($existing['replied_by'] ?: $moderatorName)), 0, 120))
            : null;
        $repliedAt = $nextReply !== ''
            ? ($existing['replied_at_label'] ?: $nowLabel)
            : null;

        $upd = $pdo->prepare(
            'UPDATE article_comments
             SET status = :st,
                 moderation_notes = :notes,
                 moderated_by = :mby,
                 moderated_at_label = :mat,
                 official_reply = :reply,
                 replied_by = :rby,
                 replied_at_label = :rat
             WHERE id = :id'
        );
        $upd->execute([
            ':st' => $nextStatus,
            ':notes' => $nextNotes !== '' ? $nextNotes : null,
            ':mby' => $moderatorName,
            ':mat' => $nowLabel,
            ':reply' => $nextReply !== '' ? $nextReply : null,
            ':rby' => $repliedBy,
            ':rat' => $repliedAt,
            ':id' => $targetId,
        ]);

        $stmt->execute([':id' => $targetId]);
        $updated = $stmt->fetch();
        jsonResponse(200, [
            'ok' => true,
            'item' => $formatComment($updated, true),
        ]);
    }

    // DELETE /api/comentarios/{id} — exclusão definitiva no CRM
    if ($resource === 'comentarios' && $method === 'DELETE' && $subResource) {
        requireAuth($pdo);
        $del = $pdo->prepare('DELETE FROM article_comments WHERE id = :id');
        $del->execute([':id' => $subResource]);
        jsonResponse(200, ['ok' => true]);
    }
}

jsonResponse(404, ['error' => 'Endpoint REST não encontrado.']);
