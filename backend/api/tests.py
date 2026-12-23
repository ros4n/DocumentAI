from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .field_detect import FieldDetectionError


class ApiTests(APITestCase):
    def setUp(self):
        user = User.objects.create_user('a@example.com', password='secret123')
        self.client.credentials(
            HTTP_AUTHORIZATION=f'Token {Token.objects.create(user=user).key}'
        )
        self.image = SimpleUploadedFile('scan.jpg', b'x', content_type='image/jpeg')

    def test_ocr_failure_returns_json_error(self):
        with patch('api.views.recognize_image', side_effect=RuntimeError('boom')):
            res = self.client.post('/api/ocr/', {'file': self.image})
        self.assertEqual(res.status_code, 500)
        self.assertIn('OCR failed', res.data['error'])

    def test_field_detection_failure_returns_502(self):
        with (
            patch('api.views.vlm_configured', return_value=True),
            patch('api.views.detect_fields_in_image', side_effect=FieldDetectionError('bad')),
        ):
            res = self.client.post('/api/documents/detect-fields/', {'image': self.image})
        self.assertEqual(res.status_code, 502)

    def test_profile_round_trips_every_field(self):
        payload = {
            'full_name': 'Alex Morgan', 'marital_status': 'Single', 'id_number': 'X1',
            'custom_fields': [{'label': 'Passport', 'value': 'P9'}],
        }
        self.client.put('/api/profile/', payload, format='json')
        data = self.client.get('/api/profile/').data
        for key, value in payload.items():
            self.assertEqual(data[key], value)
