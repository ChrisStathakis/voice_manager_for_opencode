from django.urls import path

from . import views

urlpatterns = [
    path("", views.index, name="index"),
    path("favicon.ico", views.favicon, name="favicon"),
    path("api/sessions", views.api_sessions, name="api_sessions"),
    path("api/overview", views.api_overview, name="api_overview"),
    path("api/session-info", views.api_session_info, name="api_session_info"),
    path("api/agents", views.api_agents, name="api_agents"),
    path("api/models", views.api_models, name="api_models"),
    path("api/session-config", views.api_session_config, name="api_session_config"),
    path("api/opencode", views.api_opencode, name="api_opencode"),
    path("api/reply", views.api_reply, name="api_reply"),
]
