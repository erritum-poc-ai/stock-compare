// Run in the generated Pods directory before Xcode scans dependencies.
// CocoaPods installs Debug first. Select Release with RN's own script so its
// build phase sees the matching marker and leaves these headers in place.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, chmodSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const version = '0.88.2';
const root = 'React-Core-prebuilt';
const slice = 'ios-arm64_x86_64-simulator';
const framework = join(root, 'React.xcframework', slice, 'React.framework');
const react = join(framework, 'Headers');
function edit(file: string, changes: [string | RegExp, string][]) {
  let source = readFileSync(file, 'utf8');
  for (const [before, after] of changes) {
    const updated = source.replace(before, after);
    if (updated === source)
      throw new Error('Unexpected header in ' + file + ' for ' + String(before));
    source = updated;
  }
  chmodSync(file, 0o644);
  writeFileSync(file, source);
}

execFileSync(
  process.execPath,
  [
    '../../node_modules/react-native/scripts/replace-rncore-version.js',
    '-c',
    'Release',
    '-r',
    version,
    '-p',
    process.cwd(),
  ],
  { stdio: 'inherit' },
);

// Follow RN's textual-header convention for the mixed Objective-C++,
// forwarding and internal headers outside the Objective-C umbrella. They
// remain available on explicit import in the consumer's language context.
const textual = `
AppleEventBeat.h
CallInvoker.h
Debug.h
FeatureFlags.h
MapBuffer.h
NSDataBigString.h
NSTextStorage+FontScaling.h
PlatformRunLoopObserver.h
RCTAccessibilityManager+Internal.h
RCTActivityIndicatorViewComponentView.h
RCTAppDelegate.h
RCTAppSetupUtils.h
RCTBackgroundImageUtils.h
RCTBoxShadow.h
RCTBridge+Inspector.h
RCTBridgeProxy+Cxx.h
RCTComponentViewClassDescriptor.h
RCTComponentViewDescriptor.h
RCTConversions.h
RCTConvert+CoreLocation.h
RCTConvert+Text.h
RCTConvert+Transform.h
RCTCxxBridgeDelegate.h
RCTCxxInspectorPackagerConnectionDelegate.h
RCTCxxInspectorWebSocketAdapter.h
RCTCxxUtils.h
RCTDebuggingOverlayComponentView.h
RCTDefaultReactNativeFactoryDelegate.h
RCTDependencyProvider.h
RCTEnhancedScrollView.h
RCTFabricComponentsPlugins.h
RCTFabricSurface.h
RCTFollyConvert.h
RCTFont+Private.h
RCTFrameTimingsObserver.h
RCTGradientUtils.h
RCTIdentifierPool.h
RCTImageComponentView.h
RCTImageLoaderWithAttributionProtocol.h
RCTImageResponseObserverProxy.h
RCTImageURLLoaderWithAttribution.h
RCTInputAccessoryComponentView.h
RCTJSRuntimeConfiguratorProtocol.h
RCTJscSafeUrl+Internal.h
RCTLegacyViewManagerInteropComponentView.h
RCTLegacyViewManagerInteropCoordinatorAdapter.h
RCTLinearGradient.h
RCTMessageThread.h
RCTModalHostViewComponentView.h
RCTMountingManagerDelegate.h
RCTMountingTransactionObserverCoordinator.h
RCTMountingTransactionObserving.h
RCTNetworking+Internal.h
RCTParagraphComponentAccessibilityProvider.h
RCTParagraphComponentView.h
RCTPrimitives.h
RCTPullToRefreshViewComponentView.h
RCTRadialGradient.h
RCTReactNativeFactory.h
RCTRedBox+Internal.h
RCTRedBox2AnsiParser+Internal.h
RCTRedBox2Controller+Internal.h
RCTRedBox2ErrorParser+Internal.h
RCTRedBoxController+Internal.h
RCTRedBoxHMRClient+Internal.h
RCTRootComponentView.h
RCTRootViewFactory.h
RCTSafeAreaViewComponentView.h
RCTScheduler.h
RCTScrollViewComponentView.h
RCTShadowView+Layout.h
RCTSurfacePresenterBridgeAdapter.h
RCTSurfaceRegistry.h
RCTSurfaceView+Internal.h
RCTSwitchComponentView.h
RCTTextInputComponentView.h
RCTTextInputNativeCommands.h
RCTTextInputUtils.h
RCTTouchableComponentViewProtocol.h
RCTUIConfiguratorProtocol.h
RCTUnimplementedNativeComponentView.h
RCTUnimplementedViewComponentView.h
RCTVirtualViewComponentView.h
RCTVirtualViewContainerState.h
RCTVirtualViewMode.h
RCTVirtualViewProtocol.h
RCTVirtualViewRenderState.h
Timing.h
UIView+ComponentViewProtocol.h
UIView+Private.h
View.h
`
  .trim()
  .split(/\s+/);
for (const name of textual) readFileSync(join(react, name));
edit(join(framework, 'Modules/module.modulemap'), [
  [
    '  export *',
    textual.map((name) => '  textual header "' + name + '"').join('\n') + '\n  export *',
  ],
]);

edit(join(react, 'RCTReactTaggedView.h'), [['isEqual:(id)other', 'isEqual:(nullable id)other']]);
edit(join(react, 'RCTWebSocketModule.h'), [
  [
    'SRWebSocket * (^SRWebSocketProvider)',
    'SRWebSocket * _Null_unspecified (^SRWebSocketProvider)',
  ],
]);
edit(join(react, 'RCTHTTPRequestHandler.h'), [
  ['ConfigurationProvider /*provider*/', 'ConfigurationProvider _Nullable /*provider*/'],
  ['Interceptor /*interceptor*/', 'Interceptor _Nullable /*interceptor*/'],
  ['NSURLRequest *request', 'NSURLRequest * _Nonnull request'],
]);
edit(join(react, 'RCTMultipartDataTask.h'), [
  ['NSDictionary *headers', 'NSDictionary * _Nullable headers'],
  ['NSData *content', 'NSData * _Nullable content'],
  ['NSError *error', 'NSError * _Nullable error'],
  ['NSURLRequest *request', 'NSURLRequest * _Nonnull request'],
  ['Interceptor /*interceptor*/', 'Interceptor _Nullable /*interceptor*/'],
  ['(instancetype)initWithURL:(NSURL *)', '(nonnull instancetype)initWithURL:(nonnull NSURL *)'],
  ['(RCTMultipartDataTaskCallback)', '(nonnull RCTMultipartDataTaskCallback)'],
  ['(RCTMultipartProgressCallback)', '(nullable RCTMultipartProgressCallback)'],
]);
edit(join(root, 'Headers/react/renderer/mounting/ShadowViewMutation.h'), [
  [
    /(\* @deprecated Pass parentTag instead of parentShadowView\.\n   \*\/\n)  static ShadowViewMutation/g,
    '$1  [[deprecated("Pass parentTag instead of parentShadowView.")]]\n  static ShadowViewMutation',
  ],
]);

// Each Expo pod also swaps its Debug headers during the build. Use the
// same resolver and marker as the pod build phases before editing Release.
const expoRequire = createRequire(realpathSync('../../node_modules/expo/package.json'));
const autolinking = dirname(expoRequire.resolve('expo-modules-autolinking/package.json'));
for (const pod of ['ExpoModulesCore', 'ExpoFileSystem']) {
  execFileSync(
    process.execPath,
    [
      join(autolinking, 'scripts/ios/replace-xcframework.js'),
      '-c',
      'Release',
      '-m',
      pod,
      '-x',
      resolve(pod),
    ],
    { stdio: 'inherit' },
  );
}

// Expo distributes these interfaces separately from the pnpm sources.
// Apply the same nullability contracts to the simulator's public headers.
function expoHeader(pod: string, file: string) {
  return join(pod, pod + '.xcframework', slice, pod + '.framework', 'Headers', file + '.h');
}
for (const suffix of ['', 'Download', 'ResumableDownload', 'CancelableUpload']) {
  const changes: [string, string][] = [
    ['@interface', 'NS_ASSUME_NONNULL_BEGIN\n\n@interface'],
    ['@end', '@end\n\nNS_ASSUME_NONNULL_END'],
  ];
  if (suffix === 'ResumableDownload' || suffix === 'CancelableUpload') {
    const task =
      suffix === 'ResumableDownload' ? 'NSURLSessionDownloadTask' : 'NSURLSessionUploadTask';
    changes.push([task + ' *task', task + ' * _Nonnull task']);
  }
  if (!suffix) changes.push(['(NSError *)error', '(nullable NSError *)error']);
  if (suffix === 'ResumableDownload')
    changes.push([
      '(EXDownloadDelegateOnWriteCallback)',
      '(nullable EXDownloadDelegateOnWriteCallback)',
    ]);
  if (suffix === 'CancelableUpload')
    changes.push(['(EXUploadDelegateOnSendCallback)', '(nullable EXUploadDelegateOnSendCallback)']);
  edit(expoHeader('ExpoFileSystem', 'EXSession' + suffix + 'TaskDelegate'), changes);
}
edit(expoHeader('ExpoModulesCore', 'EXFileSystemInterface'), [
  ['@protocol EXFileSystemInterface', 'NS_ASSUME_NONNULL_BEGIN\n\n@protocol EXFileSystemInterface'],
  ['@end', '@end\n\nNS_ASSUME_NONNULL_END'],
]);
edit(expoHeader('ExpoModulesCore', 'EXImageLoader'), [
  ['@protocol EXImageLoaderInterface;', '#import <ExpoModulesCore/EXImageLoaderInterface.h>'],
]);
edit(expoHeader('ExpoModulesCore', 'EXModuleRegistryHolderReactModule'), [
  ['@protocol RCTBridgeModule;', '#import <React/RCTBridgeModule.h>'],
]);

// Fabric passes a UIView (including surface hosting proxy views) to this
// delegate. Expo's Swift override already takes UIView. The legacy executor
// factory must also tell its callers that its return type is deprecated.
const delegates = join(root, 'Headers/React_RCTAppDelegate');
edit(join(delegates, 'RCTUIConfiguratorProtocol.h'), [
  [/@class RCTRootView;\n/, ''],
  // UIView changes Swift's selector inference. Preserve the original override.
  [
    'customizeRootView:(RCTRootView *)rootView;',
    'customizeRootView:(UIView *)rootView NS_SWIFT_NAME(customize(_:));',
  ],
  ['customizeRootView:(RCTRootView *)rootView', 'customizeRootView:(UIView *)rootView'],
]);
edit(join(delegates, 'RCTAppSetupUtils.h'), [
  [
    'std::unique_ptr<facebook::react::JSExecutorFactory> RCTAppSetupDefaultJsExecutorFactory(',
    '[[deprecated("Use the React Native host runtime instead of the legacy JS executor.")]]\nstd::unique_ptr<facebook::react::JSExecutorFactory> RCTAppSetupDefaultJsExecutorFactory(',
  ],
]);

// Expo's app template lists libc++ explicitly. When CocoaPods provides it
// through inherited flags, keep a single link dependency in each configuration.
const project = '../StockCompare.xcodeproj/project.pbxproj';
const configs = ['debug', 'release'].map(
  (config) => 'Target Support Files/Pods-StockCompare/Pods-StockCompare.' + config + '.xcconfig',
);
if (
  configs.every((path) =>
    /^OTHER_LDFLAGS = .* -l"?c\+\+"?(?: |$)/m.test(readFileSync(path, 'utf8')),
  )
) {
  const original = readFileSync(project, 'utf8');
  const linked = original.replace(/OTHER_LDFLAGS = \([^)]*?\$\(inherited\)[^;]*?\);/g, (flags) =>
    flags.replace(/^[ \t]*"-lc\+\+",\n/m, ''),
  );
  if (linked !== original) writeFileSync(project, linked);
}
// Xcode can resolve TOOLCHAIN_DIR to Metal's auxiliary toolchain. The Swift
// runtime lives in Xcode's compiler toolchain, alongside swiftc.
for (const config of configs) {
  const swiftPath = '$(TOOLCHAIN_DIR)/usr/lib/swift/$(PLATFORM_NAME)';
  const source = readFileSync(config, 'utf8');
  if (source.includes(swiftPath)) {
    edit(config, [
      [
        swiftPath,
        '$(DEVELOPER_DIR)/Toolchains/XcodeDefault.xctoolchain/usr/lib/swift/$(PLATFORM_NAME)',
      ],
    ]);
  }
}

// Several generated C++ sources emit no platform symbols, and Objective-C
// categories provide runtime methods without defining a class. Prelink each
// library's objects together so these methods travel with their owning pod.
// Keep every source file and the final application's normal linker checks.
for (const pod of [
  'ReactCodegen',
  'ExpoLogBox',
  'react-native-safe-area-context',
  'RNScreens',
  'RNReanimated',
]) {
  const config = join('Target Support Files', pod, pod + '.release.xcconfig');
  const settings = readFileSync(config, 'utf8');
  writeFileSync(config, settings + '\nGENERATE_MASTER_OBJECT_FILE[sdk=iphonesimulator*] = YES\n');
}

// Let Xcode run its shortcut metadata processor with the system framework
// available. The app has no dependency on App Intents at launch.
const releaseConfig = configs[1];
edit(releaseConfig, [[/^OTHER_LDFLAGS = .+$/m, '$& -weak_framework AppIntents']]);
