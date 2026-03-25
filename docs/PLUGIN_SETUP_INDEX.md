# Zotero-Claw Documentation Index

Complete documentation index for the zotero-claw plugin for Zotero 8.

## 🚀 Quick Start Guides

### For First-Time Users
1. [LOADING_GUIDE.md](LOADING_GUIDE.md) - **Start Here**
   - Prerequisites and system requirements
   - Installation methods (development mode vs. XPI)
   - Platform-specific instructions
   - Troubleshooting common issues

2. [VERIFY_SETUP.md](VERIFY_SETUP.md) - **After Installation**
   - Installation verification checklist
   - Console log interpretation
   - Debug logging setup
   - Testing core systems
   - Common error messages and solutions

### For Developers
- [DEV_MODE_SETUP.md](../DEV_MODE_SETUP.md) - Development mode configuration
- [TESTING_GUIDE.md](../TESTING_GUIDE.md) - Comprehensive testing procedures
- [QUICKSTART.md](../QUICKSTART.md) - Quick start for developers

## 📚 Feature Documentation

### Core Systems
- [AI_PROVIDER_EXTENSION.md](AI_PROVIDER_EXTENSION.md) - Extending AI providers
- [COMMAND_MODE_DESIGN.md](COMMAND_MODE_DESIGN.md) - Command mode architecture
- [COMPLETION_STATUS.md](COMPLETION_STATUS.md) - Feature completion status
- [IMPLEMENTATION_SUMMARY.md](IMPLEMENTATION_SUMMARY.md) - Implementation overview

### Integration Guides
- [im-integration-guide.md](im-integration-guide.md) - Instant messaging integration
- [im-integration-summary.md](im-integration-summary.md) - IM integration summary
- [mcp-guide.md](mcp-guide.md) - MCP server integration
- [mcp-summary.md](mcp-summary.md) - MCP integration summary
- [relay-server-design.md](relay-server-design.md) - Relay server architecture

### UI/UX
- [UI_IMPROVEMENT_PLAN.md](UI_IMPROVEMENT_PLAN.md) - UI enhancement roadmap

## 🔧 Technical Documentation

### Zotero 8 API
- [Z8_API_CURRENT_STATUS.md](Z8_API_CURRENT_STATUS.md) - API implementation status
- [Z8_API_IMPLEMENTATION_SUMMARY.md](Z8_API_IMPLEMENTATION_SUMMARY.md) - API summary
- [ZOTERO8_API_NOTES.md](ZOTERO8_API_NOTES.md) - API usage notes
- [ZOTERO_AVAILABLE_APIS.md](ZOTERO_AVAILABLE_APIS.md) - Available APIs reference

### Reference
- [QUICK_REFERENCE.md](QUICK_REFERENCE.md) - Quick reference guide

## 🗑️ Maintenance

### Removal and Cleanup
- [UNINSTALL_GUIDE.md](UNINSTALL_GUIDE.md) - Complete uninstallation guide
  - Quick uninstall (disable/remove)
  - Complete removal (including data)
  - Platform-specific cleanup
  - Clean reinstallation steps

## 📖 Recommended Reading Order

### For Users
1. Start with [LOADING_GUIDE.md](LOADING_GUIDE.md)
2. Follow with [VERIFY_SETUP.md](VERIFY_SETUP.md)
3. Configure your AI provider
4. Test basic functionality
5. Explore features in the main [README.md](../README.md)

### For Developers
1. [DEV_MODE_SETUP.md](../DEV_MODE_SETUP.md)
2. [LOADING_GUIDE.md](LOADING_GUIDE.md) - Method 1 (Development Mode)
3. [VERIFY_SETUP.md](VERIFY_SETUP.md) - Testing Core Systems section
4. [TESTING_GUIDE.md](../TESTING_GUIDE.md)
5. Feature-specific documentation as needed

### For Contributors
1. Complete user and developer paths above
2. Review [COMMAND_MODE_DESIGN.md](COMMAND_MODE_DESIGN.md)
3. Check [COMPLETION_STATUS.md](COMPLETION_STATUS.md)
4. Explore integration guides
5. Contribute!

## 🎯 Common Tasks

### Installing the Plugin
- **Development**: [LOADING_GUIDE.md](LOADING_GUIDE.md) → Method 1
- **Distribution**: [LOADING_GUIDE.md](LOADING_GUIDE.md) → Method 2

### Verifying Installation
- Quick check: [VERIFY_SETUP.md](VERIFY_SETUP.md) → Quick Verification Checklist
- Detailed check: [VERIFY_SETUP.md](VERIFY_SETUP.md) → Detailed Verification Steps

### Troubleshooting Issues
- Installation issues: [LOADING_GUIDE.md](LOADING_GUIDE.md) → Troubleshooting
- Setup issues: [VERIFY_SETUP.md](VERIFY_SETUP.md) → Common Error Messages
- Uninstallation problems: [UNINSTALL_GUIDE.md](UNINSTALL_GUIDE.md) → Troubleshooting Removal Issues

### Development Workflow
- Setup: [DEV_MODE_SETUP.md](../DEV_MODE_SETUP.md)
- Build: `npm run build`
- Test: `npm test`
- Watch: `npm run dev` (same as `npm start`)

### Removing the Plugin
- Disable: [UNINSTALL_GUIDE.md](UNINSTALL_GUIDE.md) → Quick Uninstallation
- Complete removal: [UNINSTALL_GUIDE.md](UNINSTALL_GUIDE.md) → Complete Removal

## 📝 NPM Scripts Reference

```bash
# Development
npm start              # Start development mode (hot reload)
npm run dev            # Same as npm start
npm run build          # Build for production

# Testing
npm test               # Run all tests
npm run test:unit      # Run unit tests only
npm run test:watch     # Run tests in watch mode

# Code Quality
npm run lint:check     # Check code style
npm run lint:fix       # Fix code style issues

# Utilities
npm run reload         # Show reload instructions
npm run logs           # Show log viewing instructions
npm run release        # Create a release
```

## 🔗 Quick Links

- **Main Repository**: https://github.com/user/zotero-claw
- **Issue Tracker**: https://github.com/user/zotero-claw/issues
- **Zotero 8 Docs**: https://www.zotero.org/support/dev/zotero_8_for_developers
- **Plugin Template**: https://github.com/windingwind/zotero-plugin-template

## 💡 Getting Help

### Documentation Issues
If you find errors or have suggestions for improving this documentation:
1. Check existing issues
2. Create a new issue with the "documentation" label
3. Submit a pull request with improvements

### Plugin Issues
For plugin-specific problems:
1. Check [LOADING_GUIDE.md](LOADING_GUIDE.md) → Troubleshooting
2. Check [VERIFY_SETUP.md](VERIFY_SETUP.md) → Common Error Messages
3. Search existing GitHub issues
4. Create a new issue with details

### Feature Requests
We welcome suggestions:
1. Check [COMPLETION_STATUS.md](COMPLETION_STATUS.md) for planned features
2. Review [COMMAND_MODE_DESIGN.md](COMMAND_MODE_DESIGN.md) for upcoming features
3. Submit a feature request with details

---

**Last Updated**: 2026-03-25
**Plugin Version**: 0.1.0
**Zotero Version**: 8.x

---

**Need immediate help?** Start with the [LOADING_GUIDE.md](LOADING_GUIDE.md) or [VERIFY_SETUP.md](VERIFY_SETUP.md).
