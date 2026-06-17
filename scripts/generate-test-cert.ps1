# Generates a self-signed P12 (PKCS12) certificate for local development of PDF digital signatures

Write-Host "Generating private key..."
openssl genrsa -out test-private-key.pem 2048

Write-Host "Generating certificate signing request (CSR)..."
openssl req -new -key test-private-key.pem -out test-cert.csr -subj "/C=US/ST=State/L=City/O=Gallium Local Dev/OU=Dev/CN=localhost"

Write-Host "Generating self-signed X.509 certificate..."
openssl x509 -req -days 365 -in test-cert.csr -signkey test-private-key.pem -out test-cert.pem

Write-Host "Packaging into PKCS12 (.p12) format..."
# The export password is set to "password" here.
openssl pkcs12 -export -out test-certificate.p12 -inkey test-private-key.pem -in test-cert.pem -password pass:password

Write-Host "Cleaning up temporary files..."
Remove-Item test-private-key.pem, test-cert.csr, test-cert.pem

Write-Host "Done! Generated 'test-certificate.p12' with password: 'password'"
