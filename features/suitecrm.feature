Feature: The SuiteCRM plugin on the dashboard
  Once the plugin is activated and installed, the sites folders offer the SuiteCRM builder, each AI folder lists the
  items of its kind the plugin ships, the Plugins page lists the plugin with its settings, and the project rows of
  sites and code folders carry the SUITECRM menu of cases once a site is connected.

  # Settings lists every plugin that was added; the package and what the plugin ships are on its own page.
  Scenario: Settings lists the plugin, and its own page names its package, what it ships and its settings
    Given I am on "/settings"
     Then I should see "SuiteCRM"
     When I go to "/settings/plugin/suitecrm"
     Then I should see "@webship.co/workspace-suitecrm"
      And I should see "cmd-suitecrm-project.sh"
      And I should see "suitecrm-site-builder"
      And I should see "Writes to SuiteCRM (cases)"

  Scenario: A sites folder offers the SuiteCRM builder
    Given I am on "/dev"
     Then "option[value='cmd-suitecrm-project.sh']" should be attached

  # The AI folders are searched by name: with every plugin on, a folder lists more than one page of items.
  Scenario: The AI Agents folder lists the agents the plugin ships
    Given I am on "/ai-agents?q=suitecrm-"
     Then I should see "suitecrm-site-builder"
      And I should see "suitecrm-tester"
      And I should see "suitecrm-case-worker"

  Scenario: The AI Skills folder lists the skill the plugin ships
    Given I am on "/ai-skills?q=suitecrm-scenarios"
     Then I should see "suitecrm-scenarios"

  Scenario: The AI Commands folder lists the command the plugin ships
    Given I am on "/ai-commands?q=suitecrm-test"
     Then I should see "suitecrm-test"

  Scenario: The AI Prompts folder lists the prompts the plugin ships
    Given I am on "/ai-prompts?q=suitecrm-"
     Then I should see "suitecrm-build-and-test"
      And I should see "suitecrm-case-to-branch"

  # The cases as work items (@webship.co/workspace-tracker), through the site's REST API (V8) with a person's OAuth2
  # client. The list asks the site again when its View changes. It needs a connected site (its client's secret) and a
  # project in the dev folder: CI has none, so it skips this, saying why.
  @needs-setting-suitecrm-client_secret @needs-setting-suitecrm-default_scope @needs-project-dev
  Scenario: The case list follows its View
    Given I am on "/dev"
     When I click on the element ".act-menu-suitecrm > button"
      And I click on the element ".act-menu-suitecrm a[hx-get*='/tracker/list/']"
     Then eventually I should see "All open cases ·" within 60 seconds
     When I select "My cases" from "view"
     Then eventually I should see "My cases ·" within 60 seconds
