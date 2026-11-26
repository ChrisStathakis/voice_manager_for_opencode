import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SECRET_KEY = "dictation-desk-local-only-not-a-secret"
DEBUG = False
ALLOWED_HOSTS = ["127.0.0.1", "localhost"]

INSTALLED_APPS = [
    "django.contrib.staticfiles",
    "dictation",
]

ROOT_URLCONF = "dictation.urls"

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [os.path.join(BASE_DIR, "dictation", "templates")],
        "APP_DIRS": True,
        "OPTIONS": {},
    }
]

STATIC_URL = "/static/"
STATICFILES_DIRS = [os.path.join(BASE_DIR, "dictation", "static")]
# Serve static directly from the app dir (no collectstatic needed).
WHITENOISE_USE_FINDERS = True
WHITENOISE_MAX_AGE = 0

# No database needed — everything is localStorage + OpenCode API proxy.
DATABASES = {}

USE_TZ = True
