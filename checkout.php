<?php
// checkout.php - Secure payment proxy for SyncPay
error_reporting(0); // Suppress traditional error output
ini_set('display_errors', 0);

header('Content-Type: application/json');

function returnError($message, $details = null) {
    http_response_code(500);
    echo json_encode(array(
        'message' => $message,
        'details' => $details
    ));
    exit;
}

// Global exception and error handlers to ensure JSON is always returned
set_exception_handler(function($e) {
    returnError('PHP Erro Fatal.', $e->getMessage());
});

set_error_handler(function($severity, $message, $file, $line) {
    if (error_reporting() & $severity) {
        throw new ErrorException($message, 0, $severity, $file, $line);
    }
});

// Hard check for cURL
if (!function_exists('curl_init')) {
    returnError('Extensão cURL do PHP não está habilitada na sua hospedagem. Ative-a no painel (Seletor de Versão PHP).');
}

// Get configuration
$clientId = '%%CLIENT_ID%%';
$clientSecret = '%%CLIENT_SECRET%%';
$baseUrl = '%%BASE_URL%%';

// Handle incoming JSON
$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true);

if (!$input) {
    returnError('Nenhum dado recebido pelo PHP ou formato inválido.', $rawInput);
}

$amount = isset($input['amount']) ? floatval($input['amount']) : 0;
$clientName = isset($input['client']['name']) ? $input['client']['name'] : 'Cliente';
$clientEmail = isset($input['client']['email']) ? $input['client']['email'] : 'teste@teste.com';
$doc = isset($input['client']['document']) ? $input['client']['document'] : '';
$clientDoc = preg_replace('/\D/', '', $doc);

// 1. Get Token
$ch = curl_init("$baseUrl/api/partner/v1/auth-token");
$tokenPayload = json_encode(array(
    'client_id' => $clientId,
    'client_secret' => $clientSecret
));

curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, $tokenPayload);
curl_setopt($ch, CURLOPT_HTTPHEADER, array('Content-Type: application/json'));
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false); // For compatibility with older hostings

$tokenResponse = curl_exec($ch);
$tokenError = curl_error($ch);

if ($tokenResponse === false) {
    returnError('Erro interno de conexão da hospedagem (CURL)', $tokenError);
}

$tokenData = json_decode($tokenResponse, true);

if (!$tokenData || !isset($tokenData['access_token'])) {
    returnError('Erro ao autenticar no SyncPay. Verifique seu Client ID e Secret.', $tokenResponse);
}

$token = $tokenData['access_token'];

// 2. Generate PIX
$payload = json_encode(array(
    'request_number' => 'ORDER_' . time(),
    'amount' => $amount,
    'payer' => array(
        'name' => $clientName,
        'document' => $clientDoc,
        'email' => $clientEmail
    )
));

$ch = curl_init("$baseUrl/api/partner/v1/cash-in");
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
curl_setopt($ch, CURLOPT_HTTPHEADER, array(
    'Authorization: Bearer ' . $token,
    'Content-Type: application/json'
));
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false); // For compatibility with older hostings

$response = curl_exec($ch);
$curlError = curl_error($ch);

if ($response === false) {
    returnError('Falha de conexão com a API do SyncPay', $curlError);
}

$data = json_decode($response, true);

if ($data && (isset($data['pix_code']) || isset($data['pay_in_code']))) {
    $pixCode = isset($data['pix_code']) ? $data['pix_code'] : (isset($data['pay_in_code']) ? $data['pay_in_code'] : '');
    
    // QR Code
    $qrCodeUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=' . urlencode($pixCode);
    
    echo json_encode(array(
        'qr_code' => $qrCodeUrl,
        'pay_in_code' => $pixCode,
        'message' => 'PIX Gerado com Sucesso'
    ));
} else {
    returnError('Erro ao gerar PIX no Gateway', json_encode($data));
}

curl_close($ch);
?>
